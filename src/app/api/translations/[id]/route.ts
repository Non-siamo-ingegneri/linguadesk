import { prisma } from '@/lib/prisma';
import { scopedPrisma } from '@/lib/auth/scoped-prisma';
import {
  canClientEditNotes,
  canTransitionWorkflow,
  isTerminalWorkflowState,
} from '@/lib/domain/workflow';
import { translationUpdateSchema } from '@/lib/validators/schemas';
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
  const incaricoId = Number(id);
  if (!Number.isInteger(incaricoId) || incaricoId <= 0) {
    return jsonError('ID traduzione non valido', 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError('Payload JSON non valido', 400);
  }

  const parsed = translationUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('Dati aggiornamento traduzione non validi', 400, parsed.error.flatten());
  }

  const db = scopedPrisma(auth.session);
  const data = parsed.data;
  const isAdmin = auth.session.role === 'mediatrice';

  try {
    let notifyAfterCommit: Parameters<typeof dispatchNotification>[1] | null = null;

    const responsePayload = await prisma.$transaction(async (tx) => {
      // Lock INCARICO -> TRADUZIONE_ASINCRONA FOR UPDATE per prevenire race condition sulla state machine
      await tx.$queryRaw`SELECT id_incarico FROM INCARICO WHERE id_incarico = ${incaricoId} FOR UPDATE`;
      await tx.$queryRaw`SELECT id_incarico FROM TRADUZIONE_ASINCRONA WHERE id_incarico = ${incaricoId} FOR UPDATE`;

      const traduzione = await tx.traduzioneAsincrona.findFirst({
        where: db.traduzioneWhere({ id_incarico: incaricoId }),
        include: {
          incarico: {
            include: {
              cliente: { include: { utente: true } },
            },
          },
        },
      });

      if (!traduzione) {
        throw new HttpError('Traduzione non trovata o accesso negato', 404);
      }

      if (!isAdmin) {
        if (data.stato_workflow !== undefined || data.scadenza_consegna !== undefined) {
          throw new HttpError(
            'Solo la mediatrice può avanzare lo stato o modificare la scadenza',
            403
          );
        }
        if (!canClientEditNotes(traduzione.stato_workflow)) {
          throw new HttpError(
            'Le note possono essere modificate dal cliente solo in stato da_prendere_in_carico',
            403
          );
        }
        if (data.note_richiesta === undefined) {
          throw new HttpError('Specificare note_richiesta da aggiornare', 400);
        }
        const updatedIncarico = await tx.incarico.update({
          where: { id_incarico: incaricoId },
          data: { note_richiesta: data.note_richiesta },
        });
        return { incarico: updatedIncarico, traduzione };
      }

      if (isTerminalWorkflowState(traduzione.stato_workflow)) {
        throw new HttpError(
          `Traduzione in stato terminale (${traduzione.stato_workflow}): nessuna modifica consentita`,
          422
        );
      }

      if (
        data.stato_workflow &&
        data.stato_workflow !== traduzione.stato_workflow &&
        !canTransitionWorkflow(traduzione.stato_workflow, data.stato_workflow)
      ) {
        throw new HttpError(
          `Transizione di stato non consentita da ${traduzione.stato_workflow} a ${data.stato_workflow}`,
          422
        );
      }

      if (data.note_richiesta !== undefined || data.stato_workflow === 'annullato') {
        await tx.incarico.update({
          where: { id_incarico: incaricoId },
          data: {
            ...(data.note_richiesta !== undefined ? { note_richiesta: data.note_richiesta } : {}),
            ...(data.stato_workflow === 'annullato' ? { attivo: false } : {}),
          },
        });
      }

      if (data.stato_workflow === 'annullato') {
        await tx.preventivo.updateMany({
          where: {
            id_incarico: incaricoId,
            stato_approvazione: { in: ['bozza', 'inviato'] },
          },
          data: { stato_approvazione: 'annullato' },
        });
      }

      const updated = await tx.traduzioneAsincrona.update({
        where: { id_incarico: incaricoId },
        data: {
          ...(data.stato_workflow !== undefined ? { stato_workflow: data.stato_workflow } : {}),
          ...(data.scadenza_consegna !== undefined
            ? { scadenza_consegna: data.scadenza_consegna }
            : {}),
        },
        include: { incarico: true },
      });

      if (data.stato_workflow && data.stato_workflow !== traduzione.stato_workflow) {
        notifyAfterCommit = {
          idUtente: traduzione.incarico.cliente.id_utente,
          idIncarico: incaricoId,
          tipoEvento: 'AGGIORNAMENTO_WORKFLOW',
          destinatarioEmail: traduzione.incarico.cliente.utente.email,
          oggetto: `Aggiornamento stato traduzione: ${traduzione.incarico.titolo}`,
          corpo: `Lo stato della traduzione "${traduzione.incarico.titolo}" è ora: ${data.stato_workflow}.`,
        };
      }

      return { traduzione: updated };
    });

    if (notifyAfterCommit) {
      await dispatchNotification(prisma, notifyAfterCommit);
    }

    return jsonOk(responsePayload);
  } catch (err) {
    if (err instanceof HttpError) return jsonError(err.message, err.status);
    return jsonError('Errore aggiornamento traduzione', 500);
  }
}
