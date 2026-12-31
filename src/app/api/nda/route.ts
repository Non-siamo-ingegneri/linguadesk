import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { scopedPrisma } from '@/lib/auth/scoped-prisma';
import { generateNdaPdf } from '@/lib/billing/pdf';
import { deleteStoredFile, uploadEncryptedFile } from '@/lib/crypto/storage';
import { ndaCreateSchema } from '@/lib/validators/schemas';
import { jsonError, jsonOk, requireAuth } from '@/lib/api-helpers';
import { dispatchNotification } from '@/lib/integrations/email';

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if ('error' in auth) return auth.error;

  const db = scopedPrisma(auth.session);
  const ndas = await prisma.accordoNda.findMany({
    where: db.ndaWhere(),
    include: {
      incarico: {
        include: {
          cliente: {
            include: { utente: { select: { nome: true, cognome: true, email: true } } },
          },
          servizio: true,
        },
      },
    },
    orderBy: { id_nda: 'desc' },
  });

  return jsonOk({ ndas });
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

  const parsed = ndaCreateSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('Dati NDA non validi', 400, parsed.error.flatten());
  }

  const incarico = await prisma.incarico.findUnique({
    where: { id_incarico: parsed.data.id_incarico },
    include: {
      accordo_nda: true,
      cliente: { include: { utente: true } },
      servizio: { include: { mediatrice: { include: { utente: true } } } },
    },
  });

  if (!incarico) return jsonError('Incarico non trovato', 404);
  if (!incarico.attivo) {
    return jsonError('Impossibile generare un NDA per un incarico annullato', 409);
  }
  if (incarico.accordo_nda) {
    return jsonError('Esiste già un Accordo NDA associato a questo incarico', 409);
  }

  const clienteDisplayName =
    incarico.cliente.tipologia_cliente === 'azienda' && incarico.cliente.ragione_sociale
      ? incarico.cliente.ragione_sociale
      : `${incarico.cliente.utente.nome} ${incarico.cliente.utente.cognome}`;

  const pdfBuffer = await generateNdaPdf({
    idIncarico: incarico.id_incarico,
    titoloIncarico: incarico.titolo,
    mediatriceNome: `${incarico.servizio.mediatrice.utente.nome} ${incarico.servizio.mediatrice.utente.cognome}`,
    mediatricePiva: incarico.servizio.mediatrice.partita_iva,
    clienteNome: clienteDisplayName,
    clienteCfPiva: incarico.cliente.cf_partita_iva,
    statoFirma: 'in_attesa_cliente',
  });

  const storageKey = `nda/nda_incarico_${incarico.id_incarico}_v1_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.pdf.enc`;
  await uploadEncryptedFile(storageKey, pdfBuffer, 'application/pdf');

  let nda;
  try {
    nda = await prisma.accordoNda.create({
      data: {
        percorso_pdf_nda: storageKey,
        stato_firma: 'in_attesa_cliente',
        id_incarico: incarico.id_incarico,
      },
    });
  } catch (err) {
    await deleteStoredFile(storageKey).catch(() => {});
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return jsonError('Esiste già un Accordo NDA associato a questo incarico', 409);
    }
    return jsonError('Errore creazione Accordo NDA', 500);
  }

  await dispatchNotification(prisma, {
    idUtente: incarico.cliente.id_utente,
    idIncarico: incarico.id_incarico,
    tipoEvento: 'NDA_DA_FIRMARE',
    destinatarioEmail: incarico.cliente.utente.email,
    oggetto: `Accordo NDA pronto per la firma — ${incarico.titolo}`,
    corpo: `La mediatrice ha generato l'Accordo di Non Divulgazione per l'incarico "${incarico.titolo}". Accedi alla tua area riservata per firmarlo digitalmente.`,
    attachments: [
      {
        filename: `NDA_Incarico_${incarico.id_incarico}.pdf`,
        content: pdfBuffer,
        contentType: 'application/pdf',
      },
    ],
  });

  return jsonOk({ nda }, 201);
}
