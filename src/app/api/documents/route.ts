import path from 'path';
import crypto from 'crypto';
import type { tipo_ruolo } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { scopedPrisma } from '@/lib/auth/scoped-prisma';
import { deleteStoredFile, uploadEncryptedFile } from '@/lib/crypto/storage';
import { jsonError, jsonOk, requireAuth, sanitizeFilenameForHeader } from '@/lib/api-helpers';

const MAX_FILE_SIZE = 25 * 1024 * 1024;
const ALLOWED_MIME_BY_EXT: Record<string, Set<string>> = {
  '.pdf': new Set(['application/pdf', 'application/octet-stream', '']),
  '.doc': new Set(['application/msword', 'application/octet-stream', '']),
  '.docx': new Set([
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/zip',
    'application/octet-stream',
    '',
  ]),
  '.xlsx': new Set([
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/zip',
    'application/octet-stream',
    '',
  ]),
  '.pptx': new Set([
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/zip',
    'application/octet-stream',
    '',
  ]),
  '.odt': new Set([
    'application/vnd.oasis.opendocument.text',
    'application/zip',
    'application/octet-stream',
    '',
  ]),
  '.zip': new Set(['application/zip', 'application/x-zip-compressed', 'application/octet-stream', '']),
  '.txt': new Set(['text/plain', 'application/octet-stream', '']),
  '.csv': new Set(['text/csv', 'text/plain', 'application/vnd.ms-excel', '']),
  '.rtf': new Set(['application/rtf', 'text/rtf', 'text/plain', '']),
  '.png': new Set(['image/png', 'application/octet-stream', '']),
  '.jpg': new Set(['image/jpeg', 'application/octet-stream', '']),
  '.jpeg': new Set(['image/jpeg', 'application/octet-stream', '']),
};
const ALLOWED_ROLES_ENUM: tipo_ruolo[] = ['sorgente', 'tradotto', 'bozza', 'allegato'];

function verifyMagicBytes(ext: string, buf: Buffer): boolean {
  if (ext === '.pdf') {
    return buf.length >= 4 && buf.subarray(0, 4).toString('ascii') === '%PDF';
  }
  if (ext === '.doc') {
    // Header OLE2 Compound File Binary (MS Word 97-2003)
    return (
      buf.length >= 8 &&
      buf[0] === 0xd0 &&
      buf[1] === 0xcf &&
      buf[2] === 0x11 &&
      buf[3] === 0xe0 &&
      buf[4] === 0xa1 &&
      buf[5] === 0xb1 &&
      buf[6] === 0x1a &&
      buf[7] === 0xe1
    );
  }
  if (['.docx', '.xlsx', '.pptx', '.odt', '.zip'].includes(ext)) {
    return buf.length >= 2 && buf[0] === 0x50 && buf[1] === 0x4b; // PK
  }
  if (ext === '.png') {
    return (
      buf.length >= 4 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47
    );
  }
  if (ext === '.jpg' || ext === '.jpeg') {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (ext === '.txt' || ext === '.csv' || ext === '.rtf') {
    // Rifiuta binari eseguibili (MZ / ELF) camuffati da file testuali
    if (buf.length >= 2 && buf[0] === 0x4d && buf[1] === 0x5a) return false;
    if (buf.length >= 4 && buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46) return false;
    return !buf.subarray(0, Math.min(buf.length, 512)).includes(0x00);
  }
  return true;
}

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if ('error' in auth) return auth.error;

  const { searchParams } = new URL(request.url);
  const incaricoIdParam = searchParams.get('id_incarico');
  const incaricoId = incaricoIdParam ? Number(incaricoIdParam) : undefined;

  const db = scopedPrisma(auth.session);
  const documents = await prisma.documento.findMany({
    where: db.documentoWhere(
      incaricoId && Number.isInteger(incaricoId) ? { id_incarico: incaricoId } : {}
    ),
    include: {
      incarico: { select: { id_incarico: true, titolo: true, id_cliente: true } },
    },
    orderBy: { data_upload: 'desc' },
  });

  return jsonOk({ documents });
}

export async function POST(request: Request) {
  const auth = await requireAuth(request);
  if ('error' in auth) return auth.error;

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return jsonError('Richiesta multipart/form-data non valida', 400);
  }

  const fileEntry = formData.get('file');
  const idIncaricoRaw = formData.get('id_incarico');
  const tipoRuoloRaw = String(formData.get('tipo_ruolo') ?? 'sorgente') as tipo_ruolo;

  if (!fileEntry || !(fileEntry instanceof File)) {
    return jsonError('File mancante', 400);
  }

  const idIncarico = Number(idIncaricoRaw);
  if (!Number.isInteger(idIncarico) || idIncarico <= 0) {
    return jsonError('id_incarico non valido', 400);
  }

  if (!ALLOWED_ROLES_ENUM.includes(tipoRuoloRaw)) {
    return jsonError('tipo_ruolo non valido', 400);
  }

  if (auth.session.role === 'cliente' && (tipoRuoloRaw === 'tradotto' || tipoRuoloRaw === 'bozza')) {
    return jsonError('Il cliente può caricare solo documenti sorgente o allegato', 403);
  }

  const ext = path.extname(fileEntry.name).toLowerCase();
  const allowedMimes = ALLOWED_MIME_BY_EXT[ext];
  if (!allowedMimes) {
    return jsonError(`Estensione file non consentita: ${ext || 'sconosciuta'}`, 400);
  }

  const mimeBase = (fileEntry.type || '').split(';')[0].trim().toLowerCase();
  if (!allowedMimes.has(mimeBase)) {
    return jsonError(`MIME type non coerente con l'estensione ${ext}: ${mimeBase}`, 400);
  }

  if (fileEntry.size === 0 || fileEntry.size > MAX_FILE_SIZE) {
    return jsonError('Dimensione file non valida (max 25 MB)', 400);
  }

  const buffer = Buffer.from(await fileEntry.arrayBuffer());
  if (!verifyMagicBytes(ext, buffer)) {
    return jsonError('Contenuto del file non coerente con il formato dichiarato', 400);
  }

  const db = scopedPrisma(auth.session);
  const incarico = await prisma.incarico.findFirst({
    where: db.incaricoWhere({ id_incarico: idIncarico }),
  });
  if (!incarico) {
    return jsonError('Incarico non trovato o accesso negato', 404);
  }
  if (!incarico.attivo) {
    return jsonError('Impossibile caricare documenti su un incarico annullato', 409);
  }

  const safeName = sanitizeFilenameForHeader(path.basename(fileEntry.name));
  const storageKey = `incarichi/${idIncarico}/${Date.now()}_${crypto.randomBytes(6).toString('hex')}_${safeName}.enc`;

  const { hashSha256 } = await uploadEncryptedFile(
    storageKey,
    buffer,
    mimeBase || 'application/octet-stream'
  );

  try {
    const documento = await prisma.documento.create({
      data: {
        nome_file: safeName,
        tipo_ruolo: tipoRuoloRaw,
        caricato_da: auth.session.role === 'mediatrice' ? 'mediatrice' : 'cliente',
        percorso_storage: storageKey,
        algoritmo_cifratura: 'AES-256-GCM',
        hash_sha256: hashSha256,
        dimensione_byte: BigInt(buffer.length),
        id_incarico: idIncarico,
      },
    });
    return jsonOk({ documento }, 201);
  } catch {
    await deleteStoredFile(storageKey).catch(() => {});
    return jsonError('Errore salvataggio metadati documento', 500);
  }
}
