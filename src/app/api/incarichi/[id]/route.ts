import { prisma } from '@/lib/prisma';
import { scopedPrisma } from '@/lib/auth/scoped-prisma';
import { applyRefundInTx } from '@/lib/billing/payment-processor';
import { incaricoAdminUpdateSchema } from '@/lib/validators/schemas';
import { jsonError, jsonOk, requireAuth } from '@/lib/api-helpers';

class HttpError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request);
  if ('error' in auth) return auth.error;

  const { id } = await context.params;
  const incaricoId = Number(id);
  if (!Number.isInteger(incaricoId) || incaricoId <= 0) {
    return jsonError('ID incarico non valido', 400);
  }

  const db = scopedPrisma(auth.session);
  const incarico = await prisma.incarico.findFirst({
    where: db.incaricoWhere({ id_incarico: incaricoId }),
    include: {
      servizio: true,
      cliente: {
        include: {
          utente: {
            select: {
              id_utente: true,
              nome: true,
              cognome: true,
              email: true,
              telefono: true,
            },
          },
        },
      },
      prenotazione: { include: { disponibilita: true } },
      traduzione: true,
      documenti: { orderBy: { data_upload: 'desc' } },
      accordo_nda: true,
      preventivi: {
        include: {
          transazioni: {
            include: { fattura: true },
            orderBy: { data_transazione: 'desc' },
          },
        },
        orderBy: { data_emissione: 'desc' },
      },
      // RLS su NOTIFICA: il cliente vede esclusivamente le proprie notifiche (ALTA-01)
      notifiche: {
        where: db.notificaWhere(),
        orderBy: { data_invio: 'desc' },
      },
    },
  });

  if (!incarico) {
    return jsonError('Incarico non trovato o accesso negato', 404);
  }

  return jsonOk({ incarico });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request, ['mediatrice']);
  if ('error' in auth) return auth.error;

  const { id } = await context.params;
  const incaricoId = Number(id);
  if (!Number.isInteger(incaricoId) || incaricoId <= 0) {
    return jsonError('ID incarico non valido', 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError('Payload JSON non valido', 400);
  }

  const parsed = incaricoAdminUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('Dati aggiornamento incarico non validi', 400, parsed.error.flatten());
  }

  const existing = await prisma.incarico.findUnique({
    where: { id_incarico: incaricoId },
    include: { traduzione: true },
  });
  if (!existing) return jsonError('Incarico non trovato', 404);

  if (
    existing.traduzione &&
    parsed.data.lingua_destinazione !== undefined &&
    !parsed.data.lingua_destinazione
  ) {
    return jsonError('lingua_destinazione obbligatoria per traduzioni asincrone', 400);
  }

  const updated = await prisma.incarico.update({
    where: { id_incarico: incaricoId },
    data: {
      ...(parsed.data.titolo !== undefined ? { titolo: parsed.data.titolo } : {}),
      ...(parsed.data.note_richiesta !== undefined
        ? { note_richiesta: parsed.data.note_richiesta || null }
        : {}),
      ...(parsed.data.lingua_sorgente !== undefined
        ? { lingua_sorgente: parsed.data.lingua_sorgente }
        : {}),
      ...(parsed.data.lingua_destinazione !== undefined
        ? { lingua_destinazione: parsed.data.lingua_destinazione || null }
        : {}),
    },
  });

  return jsonOk({ incarico: updated });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request, ['mediatrice']);
  if ('error' in auth) return auth.error;

  const { id } = await context.params;
  const incaricoId = Number(id);
  if (!Number.isInteger(incaricoId) || incaricoId <= 0) {
    return jsonError('ID incarico non valido', 400);
  }

  try {
    const updated = await prisma.$transaction(async (tx) => {
      // Ordine globale lock: INCARICO -> PRENOTAZIONE_SINCRONA -> DISPONIBILITA -> TRANSAZIONE_PAGAMENTO
      await tx.$queryRaw`SELECT id_incarico FROM INCARICO WHERE id_incarico = ${incaricoId} FOR UPDATE`;
      const existing = await tx.incarico.findUnique({
        where: { id_incarico: incaricoId },
        include: {
          prenotazione: true,
          traduzione: true,
          preventivi: { include: { transazioni: true } },
        },
      });
      if (!existing) throw new HttpError('Incarico non trovato', 404);

      if (existing.prenotazione?.stato_prenotazione === 'completata') {
        throw new HttpError(
          'Impossibile disattivare un incarico con sessione già completata',
          409
        );
      }
      if (existing.traduzione?.stato_workflow === 'consegnato') {
        throw new HttpError(
          'Impossibile disattivare una traduzione già consegnata',
          409
        );
      }

      if (existing.prenotazione && existing.prenotazione.stato_prenotazione !== 'annullata') {
        await tx.$queryRaw`
          SELECT id_incarico FROM PRENOTAZIONE_SINCRONA WHERE id_incarico = ${incaricoId} FOR UPDATE
        `;
        await tx.$queryRaw`
          SELECT id_disponibilita FROM DISPONIBILITA WHERE id_disponibilita = ${existing.prenotazione.id_disponibilita} FOR UPDATE
        `;
        await tx.prenotazioneSincrona.update({
          where: { id_incarico: incaricoId },
          data: { stato_prenotazione: 'annullata' },
        });
        await tx.disponibilita.update({
          where: { id_disponibilita: existing.prenotazione.id_disponibilita },
          data: { stato_slot: 'libero' },
        });
      }

      if (existing.traduzione && existing.traduzione.stato_workflow !== 'annullato') {
        await tx.traduzioneAsincrona.update({
          where: { id_incarico: incaricoId },
          data: { stato_workflow: 'annullato' },
        });
      }

      await tx.preventivo.updateMany({
        where: {
          id_incarico: incaricoId,
          stato_approvazione: { in: ['bozza', 'inviato'] },
        },
        data: { stato_approvazione: 'annullato' },
      });

      const completedTxs = existing.preventivi
        .flatMap((p) => p.transazioni)
        .filter((t) => t.stato_transazione === 'completata');
      for (const completedTx of completedTxs) {
        await tx.$queryRaw`
          SELECT id_transazione FROM TRANSAZIONE_PAGAMENTO WHERE id_transazione = ${completedTx.id_transazione} FOR UPDATE
        `;
        await applyRefundInTx(tx, completedTx.id_transazione);
      }

      return tx.incarico.update({
        where: { id_incarico: incaricoId },
        data: { attivo: false },
      });
    });

    return jsonOk({ incarico: updated });
  } catch (err) {
    if (err instanceof HttpError) return jsonError(err.message, err.status);
    return jsonError('Errore disattivazione incarico', 500);
  }
}
