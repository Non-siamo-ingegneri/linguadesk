import crypto from 'crypto';
import { prisma } from '@/lib/prisma';
import { generateNdaPdf } from '@/lib/billing/pdf';
import { deleteStoredFile, uploadEncryptedFile } from '@/lib/crypto/storage';
import { jsonError, jsonOk, requireAuth } from '@/lib/api-helpers';
import { dispatchNotification } from '@/lib/integrations/email';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request, ['mediatrice']);
  if ('error' in auth) return auth.error;

  const { id } = await context.params;
  const ndaId = Number(id);
  if (!Number.isInteger(ndaId) || ndaId <= 0) {
    return jsonError('ID NDA non valido', 400);
  }

  const nda = await prisma.accordoNda.findUnique({
    where: { id_nda: ndaId },
    include: {
      incarico: {
        include: {
          cliente: { include: { utente: true } },
          servizio: { include: { mediatrice: { include: { utente: true } } } },
        },
      },
    },
  });

  if (!nda) return jsonError('NDA non trovato', 404);
  if (nda.stato_firma !== 'firmato_cliente') {
    return jsonError(
      'La controfirma è consentita solo dopo la firma del cliente',
      409
    );
  }

  const countersignedAt = new Date();
  const clienteDisplayName =
    nda.incarico.cliente.tipologia_cliente === 'azienda' && nda.incarico.cliente.ragione_sociale
      ? nda.incarico.cliente.ragione_sociale
      : `${nda.incarico.cliente.utente.nome} ${nda.incarico.cliente.utente.cognome}`;

  // Incorpora nel PDF definitivo sigillato l'impronta SHA-256 della firma cliente e il timestamp controfirma
  const pdfFinal = await generateNdaPdf({
    idIncarico: nda.id_incarico,
    titoloIncarico: nda.incarico.titolo,
    mediatriceNome: `${nda.incarico.servizio.mediatrice.utente.nome} ${nda.incarico.servizio.mediatrice.utente.cognome}`,
    mediatricePiva: nda.incarico.servizio.mediatrice.partita_iva,
    clienteNome: clienteDisplayName,
    clienteCfPiva: nda.incarico.cliente.cf_partita_iva,
    statoFirma: 'controfirmato',
    timestampFirmaCliente: nda.timestamp_firma_cliente?.toISOString() ?? null,
    ipFirmatarioCliente: nda.ip_firmatario_cliente,
    hashDocFirmato: nda.hash_doc_firmato,
    timestampControfirma: countersignedAt.toISOString(),
  });

  const storageKey = `nda/nda_incarico_${nda.id_incarico}_final_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.pdf.enc`;
  const { hashSha256 } = await uploadEncryptedFile(storageKey, pdfFinal, 'application/pdf');

  // Update condizionale atomico; chiave univoca per impedire sovrascritture in race condition
  let count: { count: number };
  try {
    count = await prisma.accordoNda.updateMany({
      where: { id_nda: nda.id_nda, stato_firma: 'firmato_cliente' },
      data: {
        hash_doc_firmato: hashSha256,
        timestamp_controfirma_mediatrice: countersignedAt,
        percorso_pdf_nda: storageKey,
        stato_firma: 'controfirmato',
      },
    });
  } catch (err) {
    await deleteStoredFile(storageKey).catch(() => {});
    throw err;
  }

  if (count.count === 0) {
    await deleteStoredFile(storageKey).catch(() => {});
    return jsonError('NDA già controfirmato', 409);
  }

  const updated = await prisma.accordoNda.findUniqueOrThrow({
    where: { id_nda: nda.id_nda },
  });

  await dispatchNotification(prisma, {
    idUtente: nda.incarico.cliente.id_utente,
    idIncarico: nda.id_incarico,
    tipoEvento: 'NDA_CONTROFIRMATO',
    destinatarioEmail: nda.incarico.cliente.utente.email,
    oggetto: `NDA controfirmato e archiviato — ${nda.incarico.titolo}`,
    corpo: `L'Accordo di Non Divulgazione per "${nda.incarico.titolo}" è stato controfirmato dalla mediatrice ed è disponibile in archivio.`,
    attachments: [
      {
        filename: `NDA_Incarico_${nda.id_incarico}_Sigillato.pdf`,
        content: pdfFinal,
        contentType: 'application/pdf',
      },
    ],
  });

  return jsonOk({ nda: updated });
}
