import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { scopedPrisma } from '@/lib/auth/scoped-prisma';
import { downloadDecryptedFile } from '@/lib/crypto/storage';
import { buildDownloadHeaders, jsonError, requireAuth } from '@/lib/api-helpers';

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request);
  if ('error' in auth) return auth.error;

  const { id } = await context.params;
  const docId = Number(id);
  if (!Number.isInteger(docId) || docId <= 0) {
    return jsonError('ID documento non valido', 400);
  }

  const db = scopedPrisma(auth.session);
  const doc = await prisma.documento.findFirst({
    where: db.documentoWhere({ id_documento: docId }),
  });

  if (!doc) {
    return jsonError('Documento non trovato o accesso negato', 404);
  }

  try {
    const plaintext = await downloadDecryptedFile(doc.percorso_storage, doc.hash_sha256);
    return new NextResponse(new Uint8Array(plaintext), {
      status: 200,
      headers: buildDownloadHeaders(doc.nome_file, 'application/octet-stream', {
        sha256: doc.hash_sha256,
      }),
    });
  } catch (err) {
    console.error('Errore decifratura/download documento:', err);
    return jsonError('Errore verifica integrità o decifratura file', 500);
  }
}
