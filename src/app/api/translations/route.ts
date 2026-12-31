import { prisma } from '@/lib/prisma';
import { scopedPrisma } from '@/lib/auth/scoped-prisma';
import { translationCreateSchema } from '@/lib/validators/schemas';
import { jsonError, jsonOk, requireAuth } from '@/lib/api-helpers';
import { dispatchNotification } from '@/lib/integrations/email';

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if ('error' in auth) return auth.error;

  const db = scopedPrisma(auth.session);
  const translations = await prisma.traduzioneAsincrona.findMany({
    where: db.traduzioneWhere(),
    include: {
      incarico: {
        include: {
          servizio: true,
          cliente: {
            include: {
              utente: { select: { nome: true, cognome: true, email: true } },
            },
          },
          preventivi: true,
        },
      },
    },
    orderBy: { scadenza_consegna: 'asc' },
  });

  return jsonOk({ translations });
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

  const parsed = translationCreateSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('Dati traduzione non validi', 400, parsed.error.flatten());
  }

  const data = parsed.data;
  if (data.scadenza_consegna <= new Date()) {
    return jsonError('La scadenza di consegna deve essere una data futura', 400);
  }

  const targetClientId =
    auth.session.role === 'mediatrice' && data.id_cliente
      ? data.id_cliente
      : auth.session.userId;

  if (auth.session.role === 'mediatrice' && !data.id_cliente) {
    return jsonError('Specificare id_cliente per incarico manuale', 400);
  }

  const clienteTarget = await prisma.cliente.findUnique({
    where: { id_utente: targetClientId },
    include: { utente: { select: { attivo: true } } },
  });
  if (!clienteTarget || !clienteTarget.utente.attivo) {
    return jsonError('Cliente non trovato o non attivo', 404);
  }

  const servizio = await prisma.servizio.findUnique({
    where: { id_servizio: data.id_servizio },
    include: { mediatrice: { include: { utente: true } } },
  });

  if (!servizio || !servizio.attivo) {
    return jsonError('Servizio non trovato o non attivo', 404);
  }
  if (servizio.categoria !== 'asincrono') {
    return jsonError('Il servizio selezionato non è di categoria asincrona', 400);
  }

  const unitaMisura =
    servizio.unita_tariffaria === 'cartella' ? 'cartella' : 'parola';

  const result = await prisma.$transaction(async (tx) => {
    const incarico = await tx.incarico.create({
      data: {
        titolo: data.titolo,
        note_richiesta: data.note_richiesta || null,
        lingua_sorgente: data.lingua_sorgente,
        lingua_destinazione: data.lingua_destinazione,
        attivo: true,
        id_cliente: targetClientId,
        id_servizio: servizio.id_servizio,
      },
    });

    const traduzione = await tx.traduzioneAsincrona.create({
      data: {
        id_incarico: incarico.id_incarico,
        unita_misura: unitaMisura,
        quantita_metrica: data.quantita_metrica,
        scadenza_consegna: data.scadenza_consegna,
        stato_workflow: 'da_prendere_in_carico',
      },
    });

    return { incarico, traduzione };
  });

  await dispatchNotification(prisma, {
    idUtente: servizio.mediatrice.id_utente,
    idIncarico: result.incarico.id_incarico,
    tipoEvento: 'NUOVA_TRADUZIONE',
    destinatarioEmail: servizio.mediatrice.utente.email,
    oggetto: `Nuova richiesta di traduzione: ${result.incarico.titolo}`,
    corpo: `È stato creato un nuovo incarico asincrono (#${result.incarico.id_incarico}) da ${data.lingua_sorgente} a ${data.lingua_destinazione}.`,
  });

  return jsonOk(result, 201);
}
