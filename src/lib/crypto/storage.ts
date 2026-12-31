import { Readable } from 'stream';
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { decryptStreamAes256Gcm, encryptStreamAes256Gcm } from './aes';

let s3Instance: S3Client | null = null;
let bucketEnsured = false;

function getS3Config() {
  const accessKeyId = process.env.S3_ACCESS_KEY;
  const secretAccessKey = process.env.S3_SECRET_KEY;
  if (process.env.NODE_ENV === 'production' && (!accessKeyId || !secretAccessKey)) {
    throw new Error('Credenziali S3_ACCESS_KEY / S3_SECRET_KEY obbligatorie in produzione');
  }
  return {
    endpoint: process.env.S3_ENDPOINT || 'http://127.0.0.1:9000',
    bucket: process.env.S3_BUCKET || 'linguadesk-private',
    accessKeyId: accessKeyId || 'linguadesk_minio',
    secretAccessKey: secretAccessKey || 'linguadesk_minio_secret_2026',
    region: process.env.S3_REGION || 'us-east-1',
  };
}

export function getS3Client(): S3Client {
  if (!s3Instance) {
    const cfg = getS3Config();
    s3Instance = new S3Client({
      endpoint: cfg.endpoint,
      region: cfg.region,
      forcePathStyle: true,
      credentials: {
        accessKeyId: cfg.accessKeyId,
        secretAccessKey: cfg.secretAccessKey,
      },
    });
  }
  return s3Instance;
}

export async function ensureBucketExists(): Promise<void> {
  if (bucketEnsured) return;
  const { bucket } = getS3Config();
  const s3 = getS3Client();
  try {
    await s3.send(new HeadBucketCommand({ Bucket: bucket }));
    bucketEnsured = true;
  } catch {
    await s3.send(new CreateBucketCommand({ Bucket: bucket }));
    bucketEnsured = true;
  }
}

export async function uploadEncryptedFile(
  storageKey: string,
  plaintext: Buffer | Readable,
  contentType = 'application/octet-stream'
): Promise<{ hashSha256: string; encryptedSize: number; originalSize: number }> {
  await ensureBucketExists();
  const { bucket } = getS3Config();
  const inputStream = Buffer.isBuffer(plaintext) ? Readable.from(plaintext) : plaintext;
  const { encryptedBlob, hashSha256, originalSize } =
    await encryptStreamAes256Gcm(inputStream);

  await getS3Client().send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: storageKey,
      Body: encryptedBlob,
      ContentType: 'application/octet-stream',
      Metadata: {
        'original-content-type': contentType,
        'algoritmo-cifratura': 'AES-256-GCM',
      },
    })
  );

  return {
    hashSha256,
    encryptedSize: encryptedBlob.length,
    originalSize,
  };
}

export async function downloadDecryptedFile(
  storageKey: string,
  expectedSha256?: string
): Promise<Buffer> {
  await ensureBucketExists();
  const { bucket } = getS3Config();
  const response = await getS3Client().send(
    new GetObjectCommand({
      Bucket: bucket,
      Key: storageKey,
    })
  );

  if (!response.Body) {
    throw new Error('Oggetto storage vuoto o mancante');
  }

  const stream =
    response.Body instanceof Readable
      ? response.Body
      : Readable.from(Buffer.from(await response.Body.transformToByteArray()));

  return decryptStreamAes256Gcm(stream, expectedSha256);
}

export async function deleteStoredFile(storageKey: string): Promise<void> {
  await ensureBucketExists();
  const { bucket } = getS3Config();
  await getS3Client().send(
    new DeleteObjectCommand({
      Bucket: bucket,
      Key: storageKey,
    })
  );
}

export async function checkStorageHealth(): Promise<boolean> {
  try {
    if (!bucketEnsured) {
      await ensureBucketExists();
      return true;
    }
    const { bucket } = getS3Config();
    await getS3Client().send(new HeadBucketCommand({ Bucket: bucket }));
    return true;
  } catch {
    bucketEnsured = false;
    return false;
  }
}
