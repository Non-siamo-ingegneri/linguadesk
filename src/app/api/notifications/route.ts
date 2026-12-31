import { prisma } from '@/lib/prisma';
import { scopedPrisma } from '@/lib/auth/scoped-prisma';
import { manualNotificationSchema } from '@/lib/validators/schemas';
import { dispatchNotification } from '@/lib/integrations/email';
import { jsonError, jsonOk, requireAuth } from '@/lib/api-helpers';

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if ('error' in auth) return auth.error;

  const db = scopedPrisma(auth.session);
  const notifications = await prisma.notifica.findMany({
    where: db.notificaWhere(),
    include: {
      utente: { select: { nome: true, cognome: true, email: true } },
      incarico: { select: { id_incarico: true, titolo: true } },
    },
    orderBy: [{ data_invio: 'desc' }, { id_notifica: 'desc' }],
  });

  return jsonOk({ notifications });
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

  const parsed = manualNotificationSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('Dati notifica non validi', 400, parsed.error.flatten());
  }

  const utente = await prisma.utente.findUnique({
    where: { id_utente: parsed.data.id_utente },
  });
  if (!utente) return jsonError('Utente destinatario non trovato', 404);

  if (parsed.data.id_incarico) {
    const incarico = await prisma.incarico.findUnique({
      where: { id_incarico: parsed.data.id_incarico },
      select: { id_incarico: true },
    });
    if (!incarico) return jsonError('Incarico di riferimento non trovato', 404);
  }

  const notifica = await dispatchNotification(prisma, {
    idUtente: utente.id_utente,
    idIncarico: parsed.data.id_incarico ?? null,
    tipoEvento: parsed.data.tipo_evento,
    destinatarioEmail: utente.email,
    oggetto: parsed.data.oggetto,
    corpo: parsed.data.messaggio,
  });

  return jsonOk({ notification: notifica }, 201);
}
