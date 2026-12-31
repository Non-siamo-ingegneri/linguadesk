import crypto from 'crypto';
import { Readable } from 'stream';

const IV_LENGTH = 12; // 96 bit
const TAG_LENGTH = 16; // 128 bit

export function getMasterKey(keyHex?: string): Buffer {
  const hex = keyHex ?? process.env.AES_256_MASTER_KEY;
  if (!hex || !/^[0-9a-fA-F]{64}$/.test(hex)) {
    throw new Error(
      'AES_256_MASTER_KEY non valida: richiesti esattamente 64 caratteri esadecimali (32 byte)'
    );
  }
  return Buffer.from(hex, 'hex');
}

export function computeSha256(data: Buffer): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

/**
 * Cifra un buffer in AES-256-GCM.
 * Formato blob salvato su storage: [IV 12 byte][AuthTag 16 byte][Ciphertext]
 */
export function encryptBufferAes256Gcm(plaintext: Buffer, keyHex?: string): Buffer {
  const key = getMasterKey(keyHex);
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, encrypted]);
}

export function decryptBufferAes256Gcm(blob: Buffer, keyHex?: string): Buffer {
  if (blob.length < IV_LENGTH + TAG_LENGTH) {
    throw new Error('Blob cifrato corrotto o troncato');
  }
  const key = getMasterKey(keyHex);
  const iv = blob.subarray(0, IV_LENGTH);
  const authTag = blob.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
  const ciphertext = blob.subarray(IV_LENGTH + TAG_LENGTH);

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export function verifyAndDecrypt(
  blob: Buffer,
  expectedSha256: string,
  keyHex?: string
): Buffer {
  const plaintext = decryptBufferAes256Gcm(blob, keyHex);
  const actualHash = computeSha256(plaintext);
  if (actualHash !== expectedSha256) {
    throw new Error('Verifica integrità SHA-256 fallita sul file decifrato');
  }
  return plaintext;
}

/**
 * Cifratura streaming AES-256-GCM con calcolo simultaneo di SHA-256 sul plaintext.
 */
export async function encryptStreamAes256Gcm(
  input: Readable,
  keyHex?: string
): Promise<{ encryptedBlob: Buffer; hashSha256: string; originalSize: number }> {
  const key = getMasterKey(keyHex);
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const hash = crypto.createHash('sha256');
  const chunks: Buffer[] = [];
  let originalSize = 0;

  for await (const rawChunk of input) {
    const chunk = Buffer.isBuffer(rawChunk) ? rawChunk : Buffer.from(rawChunk);
    originalSize += chunk.length;
    hash.update(chunk);
    chunks.push(cipher.update(chunk));
  }
  chunks.push(cipher.final());
  const authTag = cipher.getAuthTag();

  return {
    encryptedBlob: Buffer.concat([iv, authTag, ...chunks]),
    hashSha256: hash.digest('hex'),
    originalSize,
  };
}

/**
 * Decifratura streaming AES-256-GCM con verifica opzionale di SHA-256 sul plaintext.
 */
export async function decryptStreamAes256Gcm(
  input: Readable,
  expectedSha256?: string,
  keyHex?: string
): Promise<Buffer> {
  const key = getMasterKey(keyHex);
  const rawChunks: Buffer[] = [];
  for await (const rawChunk of input) {
    rawChunks.push(Buffer.isBuffer(rawChunk) ? rawChunk : Buffer.from(rawChunk));
  }
  const blob = Buffer.concat(rawChunks);
  return expectedSha256
    ? verifyAndDecrypt(blob, expectedSha256, key.toString('hex'))
    : decryptBufferAes256Gcm(blob, key.toString('hex'));
}
