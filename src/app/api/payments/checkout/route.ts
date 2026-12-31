import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { scopedPrisma } from '@/lib/auth/scoped-prisma';
import { createLocalCheckoutSession } from '@/lib/integrations/payment';
import { jsonError, jsonOk, requireAuth } from '@/lib/api-helpers';

const checkoutSchema = z.object({
  id_preventivo: z.coerce.number().int().positive(),
  metodo_pagamento: z.string().trim().min(2).max(30).default('carta_sandbox'),
});

export async function POST(request: Request) {
  const auth = await requireAuth(request, ['cliente']);
  if ('error' in auth) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError('Payload JSON non valido', 400);
  }

  const parsed = checkoutSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('Dati checkout non validi', 400, parsed.error.flatten());
  }

  const db = scopedPrisma(auth.session);
  const quote = await prisma.preventivo.findFirst({
    where: db.preventivoWhere({ id_preventivo: parsed.data.id_preventivo }),
    include: {
      transazioni: true,
      incarico: { include: { prenotazione: true, traduzione: true } },
    },
  });

  if (!quote) {
    return jsonError('Preventivo non trovato o accesso negato', 404);
  }

  if (!quote.incarico.attivo || quote.incarico.prenotazione?.stato_prenotazione === 'annullata') {
    return jsonError('Impossibile pagare un incarico annullato', 409);
  }

  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);
  if (quote.data_validita < todayStart) {
    return jsonError('Preventivo scaduto', 409);
  }

  // Per traduzioni asincrone il preventivo va prima accettato ('approvato'); per booking sincrono è pagabile anche da 'inviato'
  const isAsync = Boolean(quote.incarico.traduzione);
  if (isAsync && quote.stato_approvazione !== 'approvato') {
    return jsonError('Accettare il preventivo prima di procedere al pagamento', 409);
  }
  if (!isAsync && quote.stato_approvazione !== 'approvato' && quote.stato_approvazione !== 'inviato') {
    return jsonError('Il preventivo non è pagabile nello stato attuale', 409);
  }

  if (quote.transazioni.some((t) => t.stato_transazione === 'completata')) {
    return jsonError('Preventivo già saldato', 409);
  }

  const tx = await prisma.transazionePagamento.create({
    data: {
      importo: quote.importo_totale,
      valuta: 'EUR',
      metodo_pagamento: parsed.data.metodo_pagamento,
      stato_transazione: 'iniziata',
      id_preventivo: quote.id_preventivo,
    },
  });

  const session = createLocalCheckoutSession(tx.id_transazione);
  const updated = await prisma.transazionePagamento.update({
    where: { id_transazione: tx.id_transazione },
    data: { id_gateway_esterno: session.gatewaySessionId },
  });

  return jsonOk(
    {
      transazione: updated,
      checkoutUrl: session.checkoutUrl,
    },
    201
  );
}
