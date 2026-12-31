import { prisma } from '@/lib/prisma';
import { scopedPrisma } from '@/lib/auth/scoped-prisma';
import { isWithinBookingChangeWindow } from '@/lib/domain/booking-policy';
import { applyRefundInTx } from '@/lib/billing/payment-processor';
import { createVideoMeetingWithRetry } from '@/lib/integrations/video';
import { dispatchNotification } from '@/lib/integrations/email';
import { bookingUpdateSchema } from '@/lib/validators/schemas';
import { jsonError, jsonOk, requireAuth } from '@/lib/api-helpers';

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
    return jsonError('ID prenotazione non valido', 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError('Payload JSON non valido', 400);
  }

  const parsed = bookingUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('Dati aggiornamento non validi', 400, parsed.error.flatten());
  }

  const db = scopedPrisma(auth.session);
  const data = parsed.data;
  const isAdmin = auth.session.role === 'mediatrice';

  const effectiveAction =
    data.action ??
    (isAdmin && data.stato_prenotazione === 'annullata'
      ? 'cancel'
      : isAdmin && data.stato_prenotazione === 'confermata'
        ? 'confirm'
        : isAdmin && data.stato_prenotazione === 'completata'
          ? 'complete'
          : undefined);

  if (!effectiveAction) {
    return jsonError('Nessuna azione valida specificata', 400);
  }

  if ((effectiveAction === 'confirm' || effectiveAction === 'complete') && !isAdmin) {
    return jsonError('Operazione consentita solo alla mediatrice', 403);
  }

  if (effectiveAction === 'update_notes') {
    if (data.note_richiesta === undefined) {
      return jsonError('Specificare note_richiesta', 400);
    }
    try {
      const updated = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id_incarico FROM INCARICO WHERE id_incarico = ${incaricoId} FOR UPDATE`;
        await tx.$queryRaw`SELECT id_incarico FROM PRENOTAZIONE_SINCRONA WHERE id_incarico = ${incaricoId} FOR UPDATE`;
        const pren = await tx.prenotazioneSincrona.findFirst({
          where: db.prenotazioneWhere({ id_incarico: incaricoId }),
        });
        if (!pren) throw new HttpError('Prenotazione non trovata o accesso negato', 404);
        if (!isAdmin && pren.stato_prenotazione !== 'in_attesa') {
          throw new HttpError('Note modificabili dal cliente solo prima della conferma', 403);
        }
        return tx.incarico.update({
          where: { id_incarico: incaricoId },
          data: { note_richiesta: data.note_richiesta },
        });
      });
      return jsonOk({ incarico: updated });
    } catch (err) {
      if (err instanceof HttpError) return jsonError(err.message, err.status);
      return jsonError('Errore aggiornamento note prenotazione', 500);
    }
  }

  if (effectiveAction === 'cancel') {
    try {
      const result = await prisma.$transaction(async (tx) => {
        // Ordine lock globale: INCARICO -> PRENOTAZIONE_SINCRONA -> DISPONIBILITA -> TRANSAZIONE_PAGAMENTO
        await tx.$queryRaw`SELECT id_incarico FROM INCARICO WHERE id_incarico = ${incaricoId} FOR UPDATE`;
        await tx.$queryRaw`SELECT id_incarico FROM PRENOTAZIONE_SINCRONA WHERE id_incarico = ${incaricoId} FOR UPDATE`;

        const pren = await tx.prenotazioneSincrona.findFirst({
          where: db.prenotazioneWhere({ id_incarico: incaricoId }),
          include: {
            incarico: {
              include: {
                cliente: { include: { utente: { select: { email: true, nome: true } } } },
                preventivi: { include: { transazioni: true } },
              },
            },
          },
        });

        if (!pren) throw new HttpError('Prenotazione non trovata o accesso negato', 404);
        if (pren.stato_prenotazione === 'annullata' || !pren.incarico.attivo) {
          throw new HttpError('Prenotazione già annullata', 409);
        }
        if (pren.stato_prenotazione === 'completata') {
          throw new HttpError('Impossibile annullare una sessione già completata', 409);
        }
        if (!isAdmin && !isWithinBookingChangeWindow(pren.data_ora_inizio)) {
          throw new HttpError(
            'Finestra di annullamento scaduta: impossibile annullare oltre i termini',
            403
          );
        }

        await tx.$queryRaw`
          SELECT id_disponibilita FROM DISPONIBILITA WHERE id_disponibilita = ${pren.id_disponibilita} FOR UPDATE
        `;

        await tx.incarico.update({
          where: { id_incarico: incaricoId },
          data: { attivo: false },
        });
        await tx.prenotazioneSincrona.update({
          where: { id_incarico: incaricoId },
          data: { stato_prenotazione: 'annullata' },
        });
        await tx.disponibilita.update({
          where: { id_disponibilita: pren.id_disponibilita },
          data: { stato_slot: 'libero' },
        });
        await tx.preventivo.updateMany({
          where: {
            id_incarico: incaricoId,
            stato_approvazione: { in: ['bozza', 'inviato'] },
          },
          data: { stato_approvazione: 'annullato' },
        });

        // Rimborso e storno fattura atomici nella stessa transazione DB
        const completedTxs = pren.incarico.preventivi
          .flatMap((p) => p.transazioni)
          .filter((t) => t.stato_transazione === 'completata');

        let refundedCount = 0;
        let stornataNumero: string | null = null;
        for (const completedTx of completedTxs) {
          await tx.$queryRaw`
            SELECT id_transazione FROM TRANSAZIONE_PAGAMENTO WHERE id_transazione = ${completedTx.id_transazione} FOR UPDATE
          `;
          const { stornataNumero: num } = await applyRefundInTx(tx, completedTx.id_transazione);
          refundedCount += 1;
          if (num) stornataNumero = num;
        }

        const updated = await tx.prenotazioneSincrona.findUnique({
          where: { id_incarico: incaricoId },
          include: { incarico: true, disponibilita: true },
        });

        return {
          updated,
          clienteId: pren.incarico.id_cliente,
          email: pren.incarico.cliente.utente.email,
          titolo: pren.incarico.titolo,
          refundedCount,
          stornataNumero,
        };
      });

      await dispatchNotification(prisma, {
        idUtente: result.clienteId,
        idIncarico: incaricoId,
        tipoEvento: 'PRENOTAZIONE_ANNULLATA',
        destinatarioEmail: result.email,
        oggetto: `Prenotazione annullata — ${result.titolo}`,
        corpo: `La prenotazione per "${result.titolo}" è stata annullata e lo slot è stato rilasciato.${result.refundedCount > 0 ? ` Il rimborso della transazione${result.stornataNumero ? ` e lo storno della fattura ${result.stornataNumero}` : ''} sono stati registrati.` : ''}`,
      });

      return jsonOk({ booking: result.updated });
    } catch (err) {
      if (err instanceof HttpError) return jsonError(err.message, err.status);
      return jsonError('Errore durante l’annullamento della prenotazione', 500);
    }
  }

  if (effectiveAction === 'reschedule') {
    if (!data.new_id_disponibilita) {
      return jsonError('Specificare new_id_disponibilita per riprogrammare', 400);
    }

    try {
      const result = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id_incarico FROM INCARICO WHERE id_incarico = ${incaricoId} FOR UPDATE`;
        await tx.$queryRaw`SELECT id_incarico FROM PRENOTAZIONE_SINCRONA WHERE id_incarico = ${incaricoId} FOR UPDATE`;

        const pren = await tx.prenotazioneSincrona.findFirst({
          where: db.prenotazioneWhere({ id_incarico: incaricoId }),
          include: {
            incarico: {
              include: {
                cliente: { include: { utente: { select: { email: true, nome: true } } } },
              },
            },
          },
        });

        if (!pren) throw new HttpError('Prenotazione non trovata o accesso negato', 404);
        // Guardia CRIT-02: vietata riprogrammazione su prenotazioni annullate o completate
        if (
          !pren.incarico.attivo ||
          (pren.stato_prenotazione !== 'in_attesa' && pren.stato_prenotazione !== 'confermata')
        ) {
          throw new HttpError(
            'Impossibile riprogrammare una prenotazione annullata o completata',
            409
          );
        }
        if (data.new_id_disponibilita === pren.id_disponibilita) {
          throw new HttpError('Il nuovo slot coincide con lo slot attuale', 400);
        }
        if (!isAdmin && !isWithinBookingChangeWindow(pren.data_ora_inizio)) {
          throw new HttpError(
            'Finestra di riprogrammazione scaduta: impossibile modificare oltre i termini',
            403
          );
        }

        // Lock ordinato ASC per prevenire deadlock e race condition tra slot
        const [firstId, secondId] = [pren.id_disponibilita, data.new_id_disponibilita!].sort(
          (a, b) => a - b
        );
        const locked = await tx.$queryRaw<
          Array<{
            id_disponibilita: number;
            data_inizio: Date;
            data_fine: Date;
            stato_slot: string;
          }>
        >`SELECT id_disponibilita, data_inizio, data_fine, stato_slot FROM DISPONIBILITA WHERE id_disponibilita IN (${firstId}, ${secondId}) ORDER BY id_disponibilita ASC FOR UPDATE`;

        const newSlot = locked.find((s) => s.id_disponibilita === data.new_id_disponibilita);
        if (!newSlot) throw new HttpError('Nuovo slot non trovato', 404);
        if (newSlot.stato_slot !== 'libero') {
          throw new HttpError('Nuovo slot non disponibile', 409);
        }
        if (new Date(newSlot.data_inizio) <= new Date()) {
          throw new HttpError('Impossibile riprogrammare su uno slot nel passato', 400);
        }

        await tx.disponibilita.update({
          where: { id_disponibilita: pren.id_disponibilita },
          data: { stato_slot: 'libero' },
        });
        await tx.disponibilita.update({
          where: { id_disponibilita: newSlot.id_disponibilita },
          data: { stato_slot: 'prenotato' },
        });

        const durataMinuti = Math.max(
          15,
          Math.round(
            (new Date(newSlot.data_fine).getTime() - new Date(newSlot.data_inizio).getTime()) /
              60000
          )
        );

        const updated = await tx.prenotazioneSincrona.update({
          where: { id_incarico: incaricoId },
          data: {
            id_disponibilita: newSlot.id_disponibilita,
            data_ora_inizio: new Date(newSlot.data_inizio),
            durata_minuti: durataMinuti,
          },
          include: { disponibilita: true, incarico: true },
        });

        return {
          updated,
          clienteId: pren.incarico.id_cliente,
          email: pren.incarico.cliente.utente.email,
          titolo: pren.incarico.titolo,
        };
      });

      await dispatchNotification(prisma, {
        idUtente: result.clienteId,
        idIncarico: incaricoId,
        tipoEvento: 'PRENOTAZIONE_RIPROGRAMMATA',
        destinatarioEmail: result.email,
        oggetto: `Sessione riprogrammata — ${result.titolo}`,
        corpo: `La sessione "${result.titolo}" è stata riprogrammata al ${result.updated.data_ora_inizio.toISOString()}.`,
      });

      return jsonOk({ booking: result.updated });
    } catch (err) {
      if (err instanceof HttpError) return jsonError(err.message, err.status);
      return jsonError('Errore durante la riprogrammazione', 500);
    }
  }

  if (effectiveAction === 'confirm') {
    try {
      const result = await prisma.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id_incarico FROM INCARICO WHERE id_incarico = ${incaricoId} FOR UPDATE`;
          await tx.$queryRaw`SELECT id_incarico FROM PRENOTAZIONE_SINCRONA WHERE id_incarico = ${incaricoId} FOR UPDATE`;

          const pren = await tx.prenotazioneSincrona.findUnique({
            where: { id_incarico: incaricoId },
            include: {
              incarico: {
                include: {
                  cliente: { include: { utente: { select: { email: true, nome: true } } } },
                },
              },
            },
          });
          if (!pren) throw new HttpError('Prenotazione non trovata', 404);
          if (!pren.incarico.attivo || pren.stato_prenotazione !== 'in_attesa') {
            throw new HttpError('Solo prenotazioni in attesa possono essere confermate', 409);
          }

          let meetingUrl = pren.url_meeting;
          let meetingExtId = pren.id_meeting_esterno;
          if (!meetingUrl) {
            const meeting = await createVideoMeetingWithRetry({
              provider: pren.provider_video,
              incaricoId,
              titolo: pren.incarico.titolo,
              dataOraInizio: pren.data_ora_inizio,
              durataMinuti: pren.durata_minuti,
            });
            meetingUrl = meeting.url_meeting;
            meetingExtId = meeting.id_meeting_esterno;
          }

          const updated = await tx.prenotazioneSincrona.update({
            where: { id_incarico: incaricoId },
            data: {
              stato_prenotazione: 'confermata',
              url_meeting: meetingUrl,
              id_meeting_esterno: meetingExtId,
            },
          });

          return {
            updated,
            clienteId: pren.incarico.id_cliente,
            email: pren.incarico.cliente.utente.email,
            nome: pren.incarico.cliente.utente.nome,
            titolo: pren.incarico.titolo,
            meetingUrl,
          };
        },
        { timeout: 15_000 }
      );

      await dispatchNotification(prisma, {
        idUtente: result.clienteId,
        idIncarico: incaricoId,
        tipoEvento: 'PRENOTAZIONE_CONFERMATA',
        destinatarioEmail: result.email,
        oggetto: `Prenotazione confermata — ${result.titolo}`,
        corpo: `Gentile ${result.nome}, la sessione "${result.titolo}" è stata confermata.${result.meetingUrl ? ` Link della sessione live: ${result.meetingUrl}` : ''}`,
      });

      return jsonOk({ booking: result.updated });
    } catch (err) {
      if (err instanceof HttpError) return jsonError(err.message, err.status);
      return jsonError('Errore durante la conferma della prenotazione', 500);
    }
  }

  // effectiveAction === 'complete'
  try {
    const updated = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id_incarico FROM INCARICO WHERE id_incarico = ${incaricoId} FOR UPDATE`;
      await tx.$queryRaw`SELECT id_incarico FROM PRENOTAZIONE_SINCRONA WHERE id_incarico = ${incaricoId} FOR UPDATE`;
      const pren = await tx.prenotazioneSincrona.findUnique({
        where: { id_incarico: incaricoId },
      });
      if (!pren) throw new HttpError('Prenotazione non trovata', 404);
      if (pren.stato_prenotazione !== 'confermata') {
        throw new HttpError('Solo prenotazioni confermate possono essere completate', 409);
      }
      return tx.prenotazioneSincrona.update({
        where: { id_incarico: incaricoId },
        data: { stato_prenotazione: 'completata' },
      });
    });
    return jsonOk({ booking: updated });
  } catch (err) {
    if (err instanceof HttpError) return jsonError(err.message, err.status);
    return jsonError('Errore durante il completamento della prenotazione', 500);
  }
}
