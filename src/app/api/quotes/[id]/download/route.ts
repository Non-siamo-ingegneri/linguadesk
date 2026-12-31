import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { scopedPrisma } from '@/lib/auth/scoped-prisma';
import { generateQuotePdf } from '@/lib/billing/pdf';
import { buildDownloadHeaders, jsonError, requireAuth } from '@/lib/api-helpers';

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request);
  if ('error' in auth) return auth.error;

  const { id } = await context.params;
  const quoteId = Number(id);
  if (!Number.isInteger(quoteId) || quoteId <= 0) {
    return jsonError('ID preventivo non valido', 400);
  }

  const db = scopedPrisma(auth.session);
  const quote = await prisma.preventivo.findFirst({
    where: db.preventivoWhere({ id_preventivo: quoteId }),
    include: {
      incarico: {
        include: {
          cliente: { include: { utente: true } },
          servizio: { include: { mediatrice: { include: { utente: true } } } },
        },
      },
    },
  });

  if (!quote) return jsonError('Preventivo non trovato o accesso negato', 404);

  const inline = new URL(request.url).searchParams.get('inline') === '1';
  const cliente = quote.incarico.cliente;
  const clienteDisplayName =
    cliente.tipologia_cliente === 'azienda' && cliente.ragione_sociale
      ? cliente.ragione_sociale
      : `${cliente.utente.nome} ${cliente.utente.cognome}`;

  const pdf = await generateQuotePdf({
    numeroPreventivo: quote.numero_preventivo,
    dataEmissione: quote.data_emissione.toISOString().slice(0, 10),
    dataValidita: quote.data_validita.toISOString().slice(0, 10),
    mediatriceNome: `${quote.incarico.servizio.mediatrice.utente.nome} ${quote.incarico.servizio.mediatrice.utente.cognome}`,
    mediatricePiva: quote.incarico.servizio.mediatrice.partita_iva,
    clienteNome: clienteDisplayName,
    clienteCfPiva: cliente.cf_partita_iva,
    incaricoTitolo: quote.incarico.titolo,
    importoNetto: Number(quote.importo_netto),
    aliquotaIva: Number(quote.aliquota_iva),
    importoTotale: Number(quote.importo_totale),
  });

  return new NextResponse(new Uint8Array(pdf), {
    status: 200,
    headers: buildDownloadHeaders(`${quote.numero_preventivo}.pdf`, 'application/pdf', {
      inline,
    }),
  });
}
