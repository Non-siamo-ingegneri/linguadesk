import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { nextSequentialCode } from '@/lib/billing/calculator';
import { generateInvoicePdf } from '@/lib/billing/pdf';
import { deleteStoredFile, uploadEncryptedFile } from '@/lib/crypto/storage';
import { createVideoMeetingWithRetry } from '@/lib/integrations/video';
import { dispatchNotification } from '@/lib/integrations/email';

export interface WebhookEventInput {
  id_gateway_esterno: string;
  event_type: 'payment.succeeded' | 'payment.failed' | 'payment.refunded';
  id_transazione?: number;
  codice_ricevuta?: string;
  metodo_pagamento?: string;
  release_hold?: boolean;
}

/**
 * Helper atomico riusabile (usato sia dal webhook payment.refunded sia dall'annullamento prenotazione):
 * segna la transazione come 'rimborsata' e storna l'eventuale fattura emessa nella stessa transazione DB.
 */
export async function applyRefundInTx(
  db: Prisma.TransactionClient,
  idTransazione: number
) {
  const updatedTx = await db.transazionePagamento.update({
    where: { id_transazione: idTransazione },
    data: { stato_transazione: 'rimborsata' },
  });
  const fattura = await db.fattura.findUnique({
    where: { id_transazione: idTransazione },
  });
  let stornataNumero: string | null = null;
  if (fattura && fattura.stato_fattura === 'emessa') {
    await db.fattura.update({
      where: { id_fattura: fattura.id_fattura },
      data: { stato_fattura: 'stornata' },
    });
    stornataNumero = fattura.numero_fattura;
  }
  return { updatedTx, stornataNumero };
}

export async function processPaymentWebhook(event: WebhookEventInput) {
  // Risoluzione preliminare dell'incarico per mantenere l'ordine globale dei lock:
  // INCARICO -> PRENOTAZIONE_SINCRONA -> DISPONIBILITA -> TRANSAZIONE_PAGAMENTO -> MEDIATRICE/FATTURA
  const preLookup = await prisma.transazionePagamento.findFirst({
    where: event.id_transazione
      ? {
          OR: [
            { id_transazione: event.id_transazione },
            { id_gateway_esterno: event.id_gateway_esterno },
          ],
        }
      : { id_gateway_esterno: event.id_gateway_esterno },
    select: {
      id_transazione: true,
      preventivo: { select: { id_incarico: true } },
    },
  });

  if (!preLookup) {
    return { found: false as const };
  }

  let notifyAfterCommit:
    | Parameters<typeof dispatchNotification>[1]
    | null = null;

  const outcome = await prisma.$transaction(
    async (db) => {
      // 1. Lock INCARICO (livello 1) e TRANSAZIONE_PAGAMENTO (livello 4) per serializzare ogni evento concorrente
      await db.$queryRaw`
        SELECT id_incarico FROM INCARICO WHERE id_incarico = ${preLookup.preventivo.id_incarico} FOR UPDATE
      `;
      await db.$queryRaw`
        SELECT id_transazione FROM TRANSAZIONE_PAGAMENTO WHERE id_transazione = ${preLookup.id_transazione} FOR UPDATE
      `;

      const tx = await db.transazionePagamento.findUnique({
        where: { id_transazione: preLookup.id_transazione },
        include: {
          fattura: true,
          preventivo: {
            include: {
              transazioni: { select: { id_transazione: true, stato_transazione: true } },
              incarico: {
                include: {
                  cliente: { include: { utente: true } },
                  servizio: { include: { mediatrice: { include: { utente: true } } } },
                  prenotazione: true,
                },
              },
            },
          },
        },
      });

      if (!tx) {
        return { found: false as const };
      }

      const incarico = tx.preventivo.incarico;

      if (event.event_type === 'payment.succeeded') {
        // Impedisce di confermare o emettere fattura per incarichi disattivati o prenotazioni annullate
        if (
          !incarico.attivo ||
          incarico.prenotazione?.stato_prenotazione === 'annullata'
        ) {
          const rejectedTx =
            tx.stato_transazione === 'iniziata'
              ? await db.transazionePagamento.update({
                  where: { id_transazione: tx.id_transazione },
                  data: {
                    id_gateway_esterno: tx.id_gateway_esterno ?? event.id_gateway_esterno,
                    stato_transazione: 'fallita',
                  },
                })
              : tx;
          return {
            found: true as const,
            rejected: true as const,
            reason: 'Incarico o prenotazione già annullata',
            transazione: rejectedTx,
          };
        }

        if (tx.stato_transazione === 'rimborsata') {
          return {
            found: true as const,
            idempotent: true,
            transazione: tx,
            fattura: tx.fattura,
            meetingUrl: incarico.prenotazione?.url_meeting ?? null,
          };
        }

        // Impedisce doppia fatturazione sullo stesso preventivo e resurrezione di preventivi non pagabili
        if (tx.stato_transazione !== 'completata') {
          const hasCompletedSibling = tx.preventivo.transazioni.some(
            (t) =>
              t.id_transazione !== tx.id_transazione &&
              t.stato_transazione === 'completata'
          );
          const invalidQuoteState = ['annullato', 'rifiutato', 'scaduto', 'bozza'].includes(
            tx.preventivo.stato_approvazione
          );
          if (hasCompletedSibling || invalidQuoteState) {
            const rejectedTx =
              tx.stato_transazione === 'iniziata'
                ? await db.transazionePagamento.update({
                    where: { id_transazione: tx.id_transazione },
                    data: {
                      id_gateway_esterno: tx.id_gateway_esterno ?? event.id_gateway_esterno,
                      stato_transazione: 'fallita',
                    },
                  })
                : tx;
            return {
              found: true as const,
              rejected: true as const,
              reason: hasCompletedSibling
                ? 'Preventivo già saldato da un’altra transazione'
                : 'Preventivo non pagabile (bozza, rifiutato, scaduto o annullato)',
              transazione: rejectedTx,
            };
          }
        }

        const needsMeeting = Boolean(incarico.prenotazione && !incarico.prenotazione.url_meeting);
        const needsInvoice = !tx.fattura;

        if (tx.stato_transazione === 'completata' && !needsInvoice && !needsMeeting) {
          return {
            found: true as const,
            idempotent: true,
            transazione: tx,
            fattura: tx.fattura,
            meetingUrl: incarico.prenotazione?.url_meeting ?? null,
          };
        }

        const codiceRicevuta =
          tx.codice_ricevuta ??
          event.codice_ricevuta ??
          `RCP-${tx.id_transazione}-${Date.now().toString(36).toUpperCase()}`;

        const updatedTx = await db.transazionePagamento.update({
          where: { id_transazione: tx.id_transazione },
          data: {
            id_gateway_esterno: tx.id_gateway_esterno ?? event.id_gateway_esterno,
            stato_transazione: 'completata',
            codice_ricevuta: codiceRicevuta,
            metodo_pagamento: event.metodo_pagamento ?? tx.metodo_pagamento,
          },
        });

        await db.preventivo.update({
          where: { id_preventivo: tx.id_preventivo },
          data: { stato_approvazione: 'approvato' },
        });

        let meetingUrl: string | null = incarico.prenotazione?.url_meeting ?? null;
        if (incarico.prenotazione) {
          if (!incarico.prenotazione.url_meeting) {
            const meeting = await createVideoMeetingWithRetry({
              provider: incarico.prenotazione.provider_video,
              incaricoId: incarico.id_incarico,
              titolo: incarico.titolo,
              dataOraInizio: incarico.prenotazione.data_ora_inizio,
              durataMinuti: incarico.prenotazione.durata_minuti,
            });
            meetingUrl = meeting.url_meeting;
            await db.prenotazioneSincrona.update({
              where: { id_incarico: incarico.id_incarico },
              data: {
                url_meeting: meeting.url_meeting,
                id_meeting_esterno: meeting.id_meeting_esterno,
                stato_prenotazione: 'confermata',
              },
            });
          } else if (incarico.prenotazione.stato_prenotazione === 'in_attesa') {
            await db.prenotazioneSincrona.update({
              where: { id_incarico: incarico.id_incarico },
              data: { stato_prenotazione: 'confermata' },
            });
          }
        }

        let fattura = tx.fattura;
        let pdfBuffer: Buffer | undefined;

        if (!fattura) {
          const imponibile = Number(tx.preventivo.importo_netto);
          const importoTotale = Number(tx.preventivo.importo_totale);
          const importoIva = Math.round((importoTotale - imponibile) * 100) / 100;
          const mediatrice = incarico.servizio.mediatrice;
          const cliente = incarico.cliente;
          const clienteDisplayName =
            cliente.tipologia_cliente === 'azienda' && cliente.ragione_sociale
              ? cliente.ragione_sociale
              : `${cliente.utente.nome} ${cliente.utente.cognome}`;

          const numeroFattura = await nextSequentialCode(
            db,
            'FAT',
            new Date().getUTCFullYear()
          );

          pdfBuffer = await generateInvoicePdf({
            numeroFattura,
            dataEmissione: new Date().toISOString().slice(0, 10),
            mediatriceNome: `${mediatrice.utente.nome} ${mediatrice.utente.cognome}`,
            mediatricePiva: mediatrice.partita_iva,
            clienteNome: clienteDisplayName,
            clienteCfPiva: cliente.cf_partita_iva,
            clienteIndirizzo: cliente.indirizzo_fiscale,
            clienteCapCitta: `${cliente.cap} ${cliente.citta}${cliente.provincia ? ` (${cliente.provincia})` : ''}`,
            clienteNazione: cliente.nazione,
            clienteSdiPec: cliente.codice_sdi_pec,
            incaricoTitolo: incarico.titolo,
            imponibile,
            importoIva,
            importoTotale,
            statoFattura: 'emessa',
            codiceRicevuta,
          });

          const storageKey = `invoices/${numeroFattura}_tx${tx.id_transazione}_${crypto.randomBytes(4).toString('hex')}.pdf.enc`;
          await uploadEncryptedFile(storageKey, pdfBuffer, 'application/pdf');

          try {
            fattura = await db.fattura.create({
              data: {
                numero_fattura: numeroFattura,
                data_emissione: new Date(),
                imponibile,
                importo_iva: importoIva,
                importo_totale: importoTotale,
                stato_fattura: 'emessa',
                percorso_pdf_fattura: storageKey,
                id_transazione: tx.id_transazione,
              },
            });
          } catch (err) {
            await deleteStoredFile(storageKey).catch(() => {});
            throw err;
          }
        }

        if (needsInvoice) {
          notifyAfterCommit = {
            idUtente: incarico.cliente.id_utente,
            idIncarico: incarico.id_incarico,
            tipoEvento: 'PAGAMENTO_CONFERMATO',
            destinatarioEmail: incarico.cliente.utente.email,
            oggetto: `Conferma pagamento e Fattura ${fattura.numero_fattura} - ${incarico.titolo}`,
            corpo: [
              `Gentile ${incarico.cliente.utente.nome},`,
              `il pagamento per l'incarico "${incarico.titolo}" è stato confermato (Ricevuta: ${codiceRicevuta}).`,
              meetingUrl ? `Link della sessione live: ${meetingUrl}` : '',
              `In allegato trovi la fattura fiscale ${fattura.numero_fattura}.`,
            ]
              .filter(Boolean)
              .join('\n\n'),
            attachments: pdfBuffer
              ? [
                  {
                    filename: `${fattura.numero_fattura}.pdf`,
                    content: pdfBuffer,
                    contentType: 'application/pdf',
                  },
                ]
              : undefined,
          };
        }

        return {
          found: true as const,
          idempotent: false,
          transazione: updatedTx,
          fattura,
          meetingUrl,
        };
      }

      if (event.event_type === 'payment.failed') {
        if (tx.stato_transazione === 'completata' || tx.stato_transazione === 'rimborsata') {
          return { found: true as const, idempotent: true, transazione: tx };
        }

        const updated = await db.transazionePagamento.update({
          where: { id_transazione: tx.id_transazione },
          data: {
            id_gateway_esterno: tx.id_gateway_esterno ?? event.id_gateway_esterno,
            stato_transazione: 'fallita',
          },
        });

        const hasCompletedSibling = tx.preventivo.transazioni.some(
          (t) => t.stato_transazione === 'completata'
        );
        const pren = incarico.prenotazione;

        if (
          event.release_hold &&
          !hasCompletedSibling &&
          pren &&
          pren.stato_prenotazione === 'in_attesa'
        ) {
          await db.$queryRaw`
            SELECT id_disponibilita FROM DISPONIBILITA WHERE id_disponibilita = ${pren.id_disponibilita} FOR UPDATE
          `;
          await db.preventivo.update({
            where: { id_preventivo: tx.id_preventivo },
            data: { stato_approvazione: 'scaduto' },
          });
          await db.prenotazioneSincrona.update({
            where: { id_incarico: pren.id_incarico },
            data: { stato_prenotazione: 'annullata' },
          });
          await db.incarico.update({
            where: { id_incarico: pren.id_incarico },
            data: { attivo: false },
          });
          await db.disponibilita.update({
            where: { id_disponibilita: pren.id_disponibilita },
            data: { stato_slot: 'libero' },
          });
        }

        return { found: true as const, idempotent: false, transazione: updated };
      }

      // payment.refunded: valido solo su transazione completata
      if (tx.stato_transazione !== 'completata') {
        return { found: true as const, idempotent: true, transazione: tx };
      }

      const { updatedTx, stornataNumero } = await applyRefundInTx(db, tx.id_transazione);

      notifyAfterCommit = {
        idUtente: incarico.cliente.id_utente,
        idIncarico: incarico.id_incarico,
        tipoEvento: 'PAGAMENTO_RIMBORSATO',
        destinatarioEmail: incarico.cliente.utente.email,
        oggetto: `Rimborso registrato${stornataNumero ? ` e storno Fattura ${stornataNumero}` : ''} — ${incarico.titolo}`,
        corpo: `Gentile ${incarico.cliente.utente.nome}, il rimborso della transazione #${tx.id_transazione} per "${incarico.titolo}" è stato registrato${stornataNumero ? ` con contestuale storno della fattura ${stornataNumero}` : ''}.`,
      };

      return { found: true as const, idempotent: false, transazione: updatedTx };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 15_000 }
  );

  if (notifyAfterCommit) {
    await dispatchNotification(prisma, notifyAfterCommit);
  }

  return outcome;
}
