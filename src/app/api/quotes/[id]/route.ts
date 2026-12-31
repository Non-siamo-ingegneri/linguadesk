import { prisma } from '@/lib/prisma';
import { scopedPrisma } from '@/lib/auth/scoped-prisma';
import { calculateQuoteFromNet } from '@/lib/billing/calculator';
import { quoteUpdateSchema } from '@/lib/validators/schemas';
import { jsonError, jsonOk, requireAuth } from '@/lib/api-helpers';
import { dispatchNotification } from '@/lib/integrations/email';

class HttpError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function PATCH(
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError('Payload JSON non valido', 400);
  }

  const parsed = quoteUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('Dati aggiornamento preventivo non validi', 400, parsed.error.flatten());
  }

  const db = scopedPrisma(auth.session);
  const pre = await prisma.preventivo.findFirst({
    where: db.preventivoWhere({ id_preventivo: quoteId }),
    select: { id_incarico: true },
  });
  if (!pre) {
    return jsonError('Preventivo non trovato o accesso negato', 404);
  }

  const data = parsed.data;
  const isAdmin = auth.session.role === 'mediatrice';
  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);

  let notifyAfterCommit: Parameters<typeof dispatchNotification>[1] | null = null;

  try {
    const result = await prisma.$transaction(async (tx) => {
      // Lock INCARICO FOR UPDATE per serializzare contro webhook payment.succeeded
      await tx.$queryRaw`
        SELECT id_incarico FROM INCARICO WHERE id_incarico = ${pre.id_incarico} FOR UPDATE
      `;

      const quote = await tx.preventivo.findFirst({
        where: db.preventivoWhere({ id_preventivo: quoteId }),
        include: {
          transazioni: true,
          incarico: {
            include: {
              cliente: { include: { utente: true } },
              servizio: { include: { mediatrice: { include: { utente: true } } } },
            },
          },
        },
      });
      if (!quote) throw new HttpError('Preventivo non trovato o accesso negato', 404);

      if (!isAdmin) {
        if (data.action !== 'accept' && data.action !== 'reject') {
          throw new HttpError('Il cliente può solo accettare o rifiutare un preventivo', 403);
        }
        if (quote.stato_approvazione !== 'inviato') {
          throw new HttpError('Il preventivo non è in stato inviato', 409);
        }
        if (!quote.incarico.attivo) {
          throw new HttpError('Impossibile operare su un incarico annullato', 409);
        }
        if (data.action === 'accept' && quote.data_validita < todayStart) {
          await tx.preventivo.update({
            where: { id_preventivo: quoteId },
            data: { stato_approvazione: 'scaduto' },
          });
          return { expiredError: true as const };
        }

        const nextStatus = data.action === 'accept' ? 'approvato' : 'rifiutato';
        const updated = await tx.preventivo.update({
          where: { id_preventivo: quoteId },
          data: { stato_approvazione: nextStatus },
        });

        notifyAfterCommit = {
          idUtente: quote.incarico.servizio.mediatrice.id_utente,
          idIncarico: quote.id_incarico,
          tipoEvento:
            nextStatus === 'approvato' ? 'PREVENTIVO_APPROVATO' : 'PREVENTIVO_RIFIUTATO',
          destinatarioEmail: quote.incarico.servizio.mediatrice.utente.email,
          oggetto: `Preventivo ${quote.numero_preventivo} ${nextStatus} — ${quote.incarico.titolo}`,
          corpo: `Il cliente ha segnato il preventivo ${quote.numero_preventivo} come "${nextStatus}".`,
        };

        return { expiredError: false as const, quote: updated };
      }

      const isPaid = quote.transazioni.some((t) => t.stato_transazione === 'completata');
      if (isPaid) {
        throw new HttpError('Impossibile modificare o annullare un preventivo già saldato', 409);
      }

      if (data.action === 'cancel') {
        const updated = await tx.preventivo.update({
          where: { id_preventivo: quoteId },
          data: { stato_approvazione: 'annullato' },
        });
        return { expiredError: false as const, quote: updated };
      }

      if (data.action === 'send') {
        if (quote.stato_approvazione !== 'bozza') {
          throw new HttpError('Solo un preventivo in stato bozza può essere inviato', 409);
        }
        const updated = await tx.preventivo.update({
          where: { id_preventivo: quoteId },
          data: { stato_approvazione: 'inviato' },
        });
        notifyAfterCommit = {
          idUtente: quote.incarico.cliente.id_utente,
          idIncarico: quote.id_incarico,
          tipoEvento: 'NUOVO_PREVENTIVO',
          destinatarioEmail: quote.incarico.cliente.utente.email,
          oggetto: `Preventivo ${quote.numero_preventivo} inviato — ${quote.incarico.titolo}`,
          corpo: `Il preventivo ${quote.numero_preventivo} (Totale: EUR ${Number(quote.importo_totale).toFixed(2)}) è pronto per la tua approvazione.`,
        };
        return { expiredError: false as const, quote: updated };
      }

      if (quote.stato_approvazione !== 'bozza' && quote.stato_approvazione !== 'inviato') {
        throw new HttpError('Solo preventivi in bozza o inviati possono essere modificati', 409);
      }

      const nextNet = data.importo_netto ?? Number(quote.importo_netto);
      const nextVat = data.aliquota_iva ?? Number(quote.aliquota_iva);
      const calc = calculateQuoteFromNet(nextNet, nextVat);

      const updated = await tx.preventivo.update({
        where: { id_preventivo: quoteId },
        data: {
          importo_netto: calc.importo_netto,
          aliquota_iva: calc.aliquota_iva,
          importo_totale: calc.importo_totale,
          ...(data.data_validita ? { data_validita: data.data_validita } : {}),
        },
      });

      return { expiredError: false as const, quote: updated };
    });

    if (result.expiredError) {
      return jsonError('Preventivo scaduto: impossibile accettare', 409);
    }

    if (notifyAfterCommit) {
      await dispatchNotification(prisma, notifyAfterCommit);
    }

    return jsonOk({ quote: result.quote });
  } catch (err) {
    if (err instanceof HttpError) return jsonError(err.message, err.status);
    return jsonError('Errore aggiornamento preventivo', 500);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request, ['mediatrice']);
  if ('error' in auth) return auth.error;

  const { id } = await context.params;
  const quoteId = Number(id);
  if (!Number.isInteger(quoteId) || quoteId <= 0) {
    return jsonError('ID preventivo non valido', 400);
  }

  const pre = await prisma.preventivo.findUnique({
    where: { id_preventivo: quoteId },
    select: { id_incarico: true },
  });
  if (!pre) return jsonError('Preventivo non trovato', 404);

  try {
    const updated = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id_incarico FROM INCARICO WHERE id_incarico = ${pre.id_incarico} FOR UPDATE
      `;
      const quote = await tx.preventivo.findUnique({
        where: { id_preventivo: quoteId },
        include: { transazioni: true },
      });
      if (!quote) throw new HttpError('Preventivo non trovato', 404);

      if (quote.transazioni.some((t) => t.stato_transazione === 'completata')) {
        throw new HttpError('Impossibile annullare (DL) un preventivo già saldato', 409);
      }

      return tx.preventivo.update({
        where: { id_preventivo: quoteId },
        data: { stato_approvazione: 'annullato' },
      });
    });

    return jsonOk({ quote: updated });
  } catch (err) {
    if (err instanceof HttpError) return jsonError(err.message, err.status);
    return jsonError('Errore annullamento preventivo', 500);
  }
}
