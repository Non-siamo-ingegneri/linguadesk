import { prisma } from '@/lib/prisma';
import { jsonOk, requireAuth } from '@/lib/api-helpers';
import { dispatchNotification } from '@/lib/integrations/email';

export async function POST(request: Request) {
  const auth = await requireAuth(request, ['mediatrice']);
  if ('error' in auth) return auth.error;

  const now = new Date();
  const next48h = new Date(now.getTime() + 48 * 60 * 60 * 1000);
  const last24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  const dueTranslations = await prisma.traduzioneAsincrona.findMany({
    where: {
      stato_workflow: { in: ['da_prendere_in_carico', 'in_traduzione', 'in_revisione'] },
      scadenza_consegna: { lte: next48h },
      incarico: { attivo: true },
    },
    include: {
      incarico: {
        include: {
          servizio: { include: { mediatrice: { include: { utente: true } } } },
        },
      },
    },
  });

  let notifiedCount = 0;

  for (const t of dueTranslations) {
    const alreadySent = await prisma.notifica.findFirst({
      where: {
        id_incarico: t.id_incarico,
        tipo_evento: 'PROMEMORIA_SCADENZA',
        data_invio: { gte: last24h },
      },
      select: { id_notifica: true },
    });
    if (alreadySent) continue;

    await dispatchNotification(prisma, {
      idUtente: t.incarico.servizio.mediatrice.id_utente,
      idIncarico: t.id_incarico,
      tipoEvento: 'PROMEMORIA_SCADENZA',
      destinatarioEmail: t.incarico.servizio.mediatrice.utente.email,
      oggetto: `Promemoria scadenza traduzione: ${t.incarico.titolo}`,
      corpo: `La consegna della traduzione #${t.id_incarico} ("${t.incarico.titolo}") è prevista per il ${t.scadenza_consegna.toISOString()}.`,
    });
    notifiedCount += 1;
  }

  return jsonOk({ notifiedCount });
}
