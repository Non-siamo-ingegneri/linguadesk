import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { scopedPrisma } from '@/lib/auth/scoped-prisma';
import { downloadDecryptedFile } from '@/lib/crypto/storage';
import { computeSha256 } from '@/lib/crypto/aes';
import { buildDownloadHeaders, jsonError, requireAuth } from '@/lib/api-helpers';

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request);
  if ('error' in auth) return auth.error;

  const { id } = await context.params;
  const invoiceId = Number(id);
  if (!Number.isInteger(invoiceId) || invoiceId <= 0) {
    return jsonError('ID fattura non valido', 400);
  }

  const db = scopedPrisma(auth.session);
  const invoice = await prisma.fattura.findFirst({
    where: db.fatturaWhere({ id_fattura: invoiceId }),
  });

  if (!invoice) {
    return jsonError('Fattura non trovata o accesso negato', 404);
  }

  const inline = new URL(request.url).searchParams.get('inline') === '1';

  try {
    const pdf = await downloadDecryptedFile(invoice.percorso_pdf_fattura);
    const sha256 = computeSha256(pdf);
    return new NextResponse(new Uint8Array(pdf), {
      status: 200,
      headers: buildDownloadHeaders(`${invoice.numero_fattura}.pdf`, 'application/pdf', {
        inline,
        sha256,
      }),
    });
  } catch (err) {
    console.error('Errore decifratura/download fattura:', err);
    return jsonError('Errore decifratura o recupero PDF fattura', 500);
  }
}
