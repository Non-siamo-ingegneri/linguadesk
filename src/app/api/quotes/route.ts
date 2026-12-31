import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { scopedPrisma } from '@/lib/auth/scoped-prisma';
import {
  calculateQuoteFromNet,
  calculateQuoteFromUnit,
  nextSequentialCode,
} from '@/lib/billing/calculator';
import { generateQuotePdf } from '@/lib/billing/pdf';
import { quoteCreateSchema } from '@/lib/validators/schemas';
import { jsonError, jsonOk, requireAuth } from '@/lib/api-helpers';
import { dispatchNotification } from '@/lib/integrations/email';

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if ('error' in auth) return auth.error;

  const db = scopedPrisma(auth.session);
  const quotes = await prisma.preventivo.findMany({
    where: db.preventivoWhere(),
    include: {
      incarico: {
        include: {
          servizio: true,
          traduzione: true,
          cliente: {
            include: { utente: { select: { nome: true, cognome: true, email: true } } },
          },
        },
      },
      transazioni: { include: { fattura: true } },
    },
    orderBy: { id_preventivo: 'desc' },
  });

  return jsonOk({ quotes });
}

export async function POST(request: Request) {
  const auth = await requireAuth(request, ['mediatrice']);
  if ('error' in auth) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError('Payload JSON non valido', 400);
  }

  const parsed = quoteCreateSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('Dati preventivo non validi', 400, parsed.error.flatten());
  }

  const data = parsed.data;
  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);
  if (data.data_validita < todayStart) {
    return jsonError('La data di validità del preventivo non può essere nel passato', 400);
  }

  const incarico = await prisma.incarico.findUnique({
    where: { id_incarico: data.id_incarico },
    include: {
      servizio: { include: { mediatrice: { include: { utente: true } } } },
      traduzione: true,
      cliente: { include: { utente: true } },
    },
  });

  if (!incarico) return jsonError('Incarico non trovato', 404);
  if (!incarico.attivo) {
    return jsonError('Impossibile creare un preventivo su un incarico annullato', 409);
  }

  // Se importo_netto è omesso su traduzione asincrona, calcola automaticamente da tariffa_base * quantita_metrica
  const calc =
    data.importo_netto !== undefined
      ? calculateQuoteFromNet(data.importo_netto, data.aliquota_iva)
      : incarico.traduzione
        ? calculateQuoteFromUnit(
            Number(incarico.servizio.tariffa_base),
            incarico.traduzione.quantita_metrica,
            data.aliquota_iva
          )
        : null;

  if (!calc) {
    return jsonError(
      'Specificare importo_netto oppure associare un incarico di traduzione asincrona',
      400
    );
  }

  const now = new Date();
  let quote;
  try {
    quote = await prisma.$transaction(
      async (tx) => {
        // Ordine lock globale: INCARICO (1) -> MEDIATRICE (5) per prevenire deadlock e TOCTOU su attivo
        const lockedInc = await tx.$queryRaw<Array<{ attivo: number | boolean }>>`
          SELECT attivo FROM INCARICO WHERE id_incarico = ${incarico.id_incarico} FOR UPDATE
        `;
        if (!lockedInc[0] || !Boolean(lockedInc[0].attivo)) {
          throw new Error('INCARICO_INATTIVO');
        }
        const numeroPreventivo = await nextSequentialCode(tx, 'PREV', now.getUTCFullYear());
        return tx.preventivo.create({
          data: {
            numero_preventivo: numeroPreventivo,
            importo_netto: calc.importo_netto,
            aliquota_iva: calc.aliquota_iva,
            importo_totale: calc.importo_totale,
            data_emissione: now,
            data_validita: data.data_validita,
            stato_approvazione: data.stato_approvazione,
            id_incarico: incarico.id_incarico,
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted }
    );
  } catch (err) {
    if (err instanceof Error && err.message === 'INCARICO_INATTIVO') {
      return jsonError('Impossibile creare un preventivo su un incarico annullato', 409);
    }
    throw err;
  }

  if (data.stato_approvazione === 'inviato') {
    const clienteDisplayName =
      incarico.cliente.tipologia_cliente === 'azienda' && incarico.cliente.ragione_sociale
        ? incarico.cliente.ragione_sociale
        : `${incarico.cliente.utente.nome} ${incarico.cliente.utente.cognome}`;

    const pdfBuffer = await generateQuotePdf({
      numeroPreventivo: quote.numero_preventivo,
      dataEmissione: now.toISOString().slice(0, 10),
      dataValidita: data.data_validita.toISOString().slice(0, 10),
      mediatriceNome: `${incarico.servizio.mediatrice.utente.nome} ${incarico.servizio.mediatrice.utente.cognome}`,
      mediatricePiva: incarico.servizio.mediatrice.partita_iva,
      clienteNome: clienteDisplayName,
      clienteCfPiva: incarico.cliente.cf_partita_iva,
      incaricoTitolo: incarico.titolo,
      importoNetto: calc.importo_netto,
      aliquotaIva: calc.aliquota_iva,
      importoTotale: calc.importo_totale,
    });

    await dispatchNotification(prisma, {
      idUtente: incarico.cliente.id_utente,
      idIncarico: incarico.id_incarico,
      tipoEvento: 'NUOVO_PREVENTIVO',
      destinatarioEmail: incarico.cliente.utente.email,
      oggetto: `Nuovo preventivo ${quote.numero_preventivo} — ${incarico.titolo}`,
      corpo: `È stato emesso il preventivo ${quote.numero_preventivo} per "${incarico.titolo}" (Totale: EUR ${calc.importo_totale.toFixed(2)}).`,
      attachments: [
        {
          filename: `${quote.numero_preventivo}.pdf`,
          content: pdfBuffer,
          contentType: 'application/pdf',
        },
      ],
    });
  }

  return jsonOk({ quote }, 201);
}
