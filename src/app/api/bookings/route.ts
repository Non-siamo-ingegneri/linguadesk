import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { scopedPrisma } from '@/lib/auth/scoped-prisma';
import { calculateQuoteFromNet, nextSequentialCode } from '@/lib/billing/calculator';
import { bookingCreateSchema } from '@/lib/validators/schemas';
import { jsonError, jsonOk, requireAuth } from '@/lib/api-helpers';
import { dispatchNotification } from '@/lib/integrations/email';

class HttpError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if ('error' in auth) return auth.error;

  const db = scopedPrisma(auth.session);
  const bookings = await prisma.prenotazioneSincrona.findMany({
    where: db.prenotazioneWhere(),
    include: {
      disponibilita: true,
      incarico: {
        include: {
          servizio: true,
          cliente: {
            include: {
              utente: { select: { nome: true, cognome: true, email: true } },
            },
          },
          preventivi: {
            include: { transazioni: { include: { fattura: true } } },
          },
        },
      },
    },
    orderBy: { data_ora_inizio: 'desc' },
  });

  return jsonOk({ bookings });
}

export async function POST(request: Request) {
  const auth = await requireAuth(request);
  if ('error' in auth) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError('Payload JSON non valido', 400);
  }

  const parsed = bookingCreateSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('Dati prenotazione non validi', 400, parsed.error.flatten());
  }

  const data = parsed.data;
  const targetClientId =
    auth.session.role === 'mediatrice' && data.id_cliente
      ? data.id_cliente
      : auth.session.userId;

  if (auth.session.role === 'mediatrice' && !data.id_cliente) {
    return jsonError('Specificare id_cliente per inserimento manuale da parte della mediatrice', 400);
  }

  const clienteTarget = await prisma.cliente.findUnique({
    where: { id_utente: targetClientId },
    include: { utente: { select: { email: true, nome: true, attivo: true } } },
  });
  if (!clienteTarget || !clienteTarget.utente.attivo) {
    return jsonError('Cliente non trovato o non attivo', 404);
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      // Lock pessimistico InnoDB per prevenire race condition sullo stesso slot (TC-03)
      const lockedSlots = await tx.$queryRaw<
        Array<{
          id_disponibilita: number;
          data_inizio: Date;
          data_fine: Date;
          stato_slot: string;
        }>
      >`SELECT id_disponibilita, data_inizio, data_fine, stato_slot FROM DISPONIBILITA WHERE id_disponibilita = ${data.id_disponibilita} FOR UPDATE`;

      const slot = lockedSlots[0];
      if (!slot) {
        throw new HttpError('Slot disponibilità non trovato', 404);
      }
      if (slot.stato_slot !== 'libero') {
        throw new HttpError('Slot già prenotato o bloccato', 409);
      }

      const slotStart = new Date(slot.data_inizio);
      const slotEnd = new Date(slot.data_fine);
      if (slotStart <= new Date()) {
        throw new HttpError('Impossibile prenotare uno slot nel passato', 400);
      }

      const servizio = await tx.servizio.findUnique({
        where: { id_servizio: data.id_servizio },
      });
      if (!servizio || !servizio.attivo) {
        throw new HttpError('Servizio non trovato o non attivo', 404);
      }
      if (servizio.categoria !== 'sincrono') {
        throw new HttpError('Il servizio selezionato non è di categoria sincrona', 400);
      }

      const durataMinuti = Math.max(
        15,
        Math.round((slotEnd.getTime() - slotStart.getTime()) / 60000)
      );

      const unitMultiplier =
        servizio.unita_tariffaria === 'ora' ? durataMinuti / 60 : 1;
      const netAmount = Number(servizio.tariffa_base) * unitMultiplier;
      const quoteCalc = calculateQuoteFromNet(netAmount, 22);

      await tx.disponibilita.update({
        where: { id_disponibilita: slot.id_disponibilita },
        data: { stato_slot: 'prenotato' },
      });

      const incarico = await tx.incarico.create({
        data: {
          titolo: data.titolo,
          note_richiesta: data.note_richiesta || null,
          lingua_sorgente: data.lingua_sorgente,
          lingua_destinazione: data.lingua_destinazione || null,
          attivo: true,
          id_cliente: targetClientId,
          id_servizio: servizio.id_servizio,
        },
      });

      const prenotazione = await tx.prenotazioneSincrona.create({
        data: {
          id_incarico: incarico.id_incarico,
          data_ora_inizio: slotStart,
          durata_minuti: durataMinuti,
          provider_video: data.provider_video,
          stato_prenotazione: 'in_attesa',
          id_disponibilita: slot.id_disponibilita,
        },
      });

      const now = new Date();
      const validita = new Date(now.getTime() + 7 * 86400000);
      const numeroPreventivo = await nextSequentialCode(tx, 'PREV', now.getUTCFullYear());

      const preventivo = await tx.preventivo.create({
        data: {
          numero_preventivo: numeroPreventivo,
          importo_netto: quoteCalc.importo_netto,
          aliquota_iva: quoteCalc.aliquota_iva,
          importo_totale: quoteCalc.importo_totale,
          data_emissione: now,
          data_validita: validita,
          stato_approvazione: 'inviato',
          id_incarico: incarico.id_incarico,
        },
      });

      return { incarico, prenotazione, preventivo };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });

    await dispatchNotification(prisma, {
      idUtente: targetClientId,
      idIncarico: result.incarico.id_incarico,
      tipoEvento: 'NUOVA_PRENOTAZIONE',
      destinatarioEmail: clienteTarget.utente.email,
      oggetto: `Prenotazione registrata (${result.preventivo.numero_preventivo}) — ${result.incarico.titolo}`,
      corpo: `Gentile ${clienteTarget.utente.nome},\n\nla tua prenotazione per "${result.incarico.titolo}" è in attesa di conferma pagamento (Totale EUR ${Number(result.preventivo.importo_totale).toFixed(2)}).`,
    });

    return jsonOk(result, 201);
  } catch (err) {
    if (err instanceof HttpError) {
      return jsonError(err.message, err.status);
    }
    console.error('Errore booking:', err);
    return jsonError('Errore interno durante la prenotazione', 500);
  }
}
