import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { scopedPrisma } from '@/lib/auth/scoped-prisma';
import { nextSequentialCode } from '@/lib/billing/calculator';
import { generateInvoicePdf } from '@/lib/billing/pdf';
import { deleteStoredFile, uploadEncryptedFile } from '@/lib/crypto/storage';
import { dispatchNotification } from '@/lib/integrations/email';
import { jsonError, jsonOk, requireAuth } from '@/lib/api-helpers';

const manualInvoiceSchema = z.object({
  id_transazione: z.coerce.number().int().positive(),
});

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
  const invoices = await prisma.fattura.findMany({
    where: db.fatturaWhere(),
    include: {
      transazione: {
        include: {
          preventivo: {
            include: {
              incarico: {
                select: {
                  id_incarico: true,
                  titolo: true,
                  cliente: {
                    include: {
                      utente: { select: { nome: true, cognome: true, email: true } },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    orderBy: [{ data_emissione: 'desc' }, { id_fattura: 'desc' }],
  });

  return jsonOk({ invoices });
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

  const parsed = manualInvoiceSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('ID transazione non valido', 400, parsed.error.flatten());
  }

  const pre = await prisma.transazionePagamento.findUnique({
    where: { id_transazione: parsed.data.id_transazione },
    select: { preventivo: { select: { id_incarico: true } } },
  });
  if (!pre) return jsonError('Transazione non trovata', 404);

  try {
    const result = await prisma.$transaction(
      async (db) => {
        await db.$queryRaw`
          SELECT id_incarico FROM INCARICO WHERE id_incarico = ${pre.preventivo.id_incarico} FOR UPDATE
        `;
        await db.$queryRaw`
          SELECT id_transazione FROM TRANSAZIONE_PAGAMENTO WHERE id_transazione = ${parsed.data.id_transazione} FOR UPDATE
        `;

        const tx = await db.transazionePagamento.findUnique({
          where: { id_transazione: parsed.data.id_transazione },
          include: {
            fattura: true,
            preventivo: {
              include: {
                incarico: {
                  include: {
                    cliente: { include: { utente: true } },
                    servizio: { include: { mediatrice: { include: { utente: true } } } },
                  },
                },
              },
            },
          },
        });

        if (!tx) throw new HttpError('Transazione non trovata', 404);
        if (tx.stato_transazione !== 'completata') {
          throw new HttpError('Fattura emettibile solo per transazione completata', 409);
        }
        if (tx.fattura) {
          throw new HttpError('Fattura già emessa per questa transazione', 409);
        }
        const siblingInvoice = await db.fattura.findFirst({
          where: { transazione: { id_preventivo: tx.id_preventivo } },
        });
        if (siblingInvoice) {
          throw new HttpError('Fattura già emessa per il preventivo associato', 409);
        }

        const numeroFattura = await nextSequentialCode(
          db,
          'FAT',
          new Date().getUTCFullYear()
        );
        const imponibile = Number(tx.preventivo.importo_netto);
        const importoTotale = Number(tx.preventivo.importo_totale);
        const importoIva = Math.round((importoTotale - imponibile) * 100) / 100;

        const inc = tx.preventivo.incarico;
        const clienteNome =
          inc.cliente.tipologia_cliente === 'azienda' && inc.cliente.ragione_sociale
            ? inc.cliente.ragione_sociale
            : `${inc.cliente.utente.nome} ${inc.cliente.utente.cognome}`;

        const pdf = await generateInvoicePdf({
          numeroFattura,
          dataEmissione: new Date().toISOString().slice(0, 10),
          mediatriceNome: `${inc.servizio.mediatrice.utente.nome} ${inc.servizio.mediatrice.utente.cognome}`,
          mediatricePiva: inc.servizio.mediatrice.partita_iva,
          clienteNome,
          clienteCfPiva: inc.cliente.cf_partita_iva,
          clienteIndirizzo: inc.cliente.indirizzo_fiscale,
          clienteCapCitta: `${inc.cliente.cap} ${inc.cliente.citta}${inc.cliente.provincia ? ` (${inc.cliente.provincia})` : ''}`,
          clienteNazione: inc.cliente.nazione,
          clienteSdiPec: inc.cliente.codice_sdi_pec,
          incaricoTitolo: inc.titolo,
          imponibile,
          importoIva,
          importoTotale,
          statoFattura: 'emessa',
          codiceRicevuta: tx.codice_ricevuta,
        });

        const storageKey = `invoices/${numeroFattura}_tx${tx.id_transazione}_${crypto.randomBytes(4).toString('hex')}.pdf.enc`;
        await uploadEncryptedFile(storageKey, pdf, 'application/pdf');

        let invoice;
        try {
          invoice = await db.fattura.create({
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

        return { invoice, pdf, inc, importoTotale };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 15_000 }
    );

    await dispatchNotification(prisma, {
      idUtente: result.inc.cliente.id_utente,
      idIncarico: result.inc.id_incarico,
      tipoEvento: 'FATTURA_EMESSA',
      destinatarioEmail: result.inc.cliente.utente.email,
      oggetto: `Fattura ${result.invoice.numero_fattura} — ${result.inc.titolo}`,
      corpo: `È disponibile la fattura fiscale ${result.invoice.numero_fattura} per "${result.inc.titolo}" (Totale: EUR ${result.importoTotale.toFixed(2)}).`,
      attachments: [
        {
          filename: `${result.invoice.numero_fattura}.pdf`,
          content: result.pdf,
          contentType: 'application/pdf',
        },
      ],
    });

    return jsonOk({ invoice: result.invoice }, 201);
  } catch (err) {
    if (err instanceof HttpError) return jsonError(err.message, err.status);
    return jsonError('Errore durante emissione fattura', 500);
  }
}
