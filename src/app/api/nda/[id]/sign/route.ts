import crypto from 'crypto';
import { prisma } from '@/lib/prisma';
import { scopedPrisma } from '@/lib/auth/scoped-prisma';
import { generateNdaPdf } from '@/lib/billing/pdf';
import { deleteStoredFile, uploadEncryptedFile } from '@/lib/crypto/storage';
import { ndaSignSchema } from '@/lib/validators/schemas';
import { getClientIp, jsonError, jsonOk, requireAuth } from '@/lib/api-helpers';
import { dispatchNotification } from '@/lib/integrations/email';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request, ['cliente']);
  if ('error' in auth) return auth.error;

  const { id } = await context.params;
  const ndaId = Number(id);
  if (!Number.isInteger(ndaId) || ndaId <= 0) {
    return jsonError('ID NDA non valido', 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError('Payload JSON non valido', 400);
  }

  const parsed = ndaSignSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('Accettazione e firma obbligatorie', 400, parsed.error.flatten());
  }

  const db = scopedPrisma(auth.session);
  const nda = await prisma.accordoNda.findFirst({
    where: db.ndaWhere({ id_nda: ndaId }),
    include: {
      incarico: {
        include: {
          cliente: { include: { utente: true } },
          servizio: { include: { mediatrice: { include: { utente: true } } } },
        },
      },
    },
  });

  if (!nda) return jsonError('NDA non trovato o accesso negato', 404);
  if (nda.stato_firma !== 'in_attesa_cliente') {
    return jsonError('NDA già firmato e immutabile', 409);
  }

  const signedAt = new Date();
  const ip = getClientIp(request);
  const clienteDisplayName =
    nda.incarico.cliente.tipologia_cliente === 'azienda' && nda.incarico.cliente.ragione_sociale
      ? `${nda.incarico.cliente.ragione_sociale} (firmato da ${parsed.data.firmatario_nome})`
      : parsed.data.firmatario_nome;

  // Genera il PDF firmato dal cliente; l'hash probatorio SHA-256 corrisponde esattamente al PDF archiviato
  const pdfSigned = await generateNdaPdf({
    idIncarico: nda.id_incarico,
    titoloIncarico: nda.incarico.titolo,
    mediatriceNome: `${nda.incarico.servizio.mediatrice.utente.nome} ${nda.incarico.servizio.mediatrice.utente.cognome}`,
    mediatricePiva: nda.incarico.servizio.mediatrice.partita_iva,
    clienteNome: clienteDisplayName,
    clienteCfPiva: nda.incarico.cliente.cf_partita_iva,
    statoFirma: 'firmato_cliente',
    timestampFirmaCliente: signedAt.toISOString(),
    ipFirmatarioCliente: ip,
  });

  const storageKey = `nda/nda_incarico_${nda.id_incarico}_signed_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.pdf.enc`;
  const { hashSha256 } = await uploadEncryptedFile(storageKey, pdfSigned, 'application/pdf');

  // Update condizionale atomico per prevenire firme concorrenti e corruzione dell'hash
  let count: { count: number };
  try {
    count = await prisma.accordoNda.updateMany({
      where: { id_nda: nda.id_nda, stato_firma: 'in_attesa_cliente' },
      data: {
        hash_doc_firmato: hashSha256,
        timestamp_firma_cliente: signedAt,
        ip_firmatario_cliente: ip,
        percorso_pdf_nda: storageKey,
        stato_firma: 'firmato_cliente',
      },
    });
  } catch (err) {
    await deleteStoredFile(storageKey).catch(() => {});
    throw err;
  }

  if (count.count === 0) {
    await deleteStoredFile(storageKey).catch(() => {});
    return jsonError('NDA già firmato e immutabile', 409);
  }

  const updated = await prisma.accordoNda.findUniqueOrThrow({
    where: { id_nda: nda.id_nda },
  });

  await dispatchNotification(prisma, {
    idUtente: nda.incarico.servizio.mediatrice.id_utente,
    idIncarico: nda.id_incarico,
    tipoEvento: 'NDA_FIRMATO_CLIENTE',
    destinatarioEmail: nda.incarico.servizio.mediatrice.utente.email,
    oggetto: `NDA firmato dal cliente — ${nda.incarico.titolo}`,
    corpo: `Il cliente ha firmato digitalmente l'NDA dell'incarico "${nda.incarico.titolo}" (IP: ${ip}). Procedi con la controfirma dalla console admin.`,
  });

  return jsonOk({ nda: updated });
}
