import { prisma } from '@/lib/prisma';
import { scopedPrisma } from '@/lib/auth/scoped-prisma';
import { jsonOk, requireAuth } from '@/lib/api-helpers';

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if ('error' in auth) return auth.error;

  const db = scopedPrisma(auth.session);
  const incarichi = await prisma.incarico.findMany({
    where: db.incaricoWhere(),
    include: {
      servizio: true,
      cliente: {
        include: {
          utente: { select: { nome: true, cognome: true, email: true } },
        },
      },
      prenotazione: true,
      traduzione: true,
      accordo_nda: true,
      preventivi: true,
    },
    orderBy: { data_creazione: 'desc' },
  });

  return jsonOk({ incarichi });
}
