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
  const ndaId = Number(id);
  if (!Number.isInteger(ndaId) || ndaId <= 0) {
    return jsonError('ID NDA non valido', 400);
  }

  const db = scopedPrisma(auth.session);
  const nda = await prisma.accordoNda.findFirst({
    where: db.ndaWhere({ id_nda: ndaId }),
  });

  if (!nda) return jsonError('NDA non trovato o accesso negato', 404);

  const inline = new URL(request.url).searchParams.get('inline') === '1';

  try {
    // Verifica SHA-256 integrità sul PDF firmato/controfirmato (ALTA-07)
    const pdfBuffer = await downloadDecryptedFile(
      nda.percorso_pdf_nda,
      nda.hash_doc_firmato ?? undefined
    );
    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: buildDownloadHeaders(`NDA_Incarico_${nda.id_incarico}.pdf`, 'application/pdf', {
        inline,
        sha256: nda.hash_doc_firmato ?? undefined,
      }),
    });
  } catch (err) {
    console.error('Errore decifratura/download NDA:', err);
    return jsonError('Errore verifica integrità o decifratura PDF NDA', 500);
  }
}
