import { prisma } from '@/lib/prisma';
import { scopedPrisma } from '@/lib/auth/scoped-prisma';
import { jsonOk, requireAuth } from '@/lib/api-helpers';

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if ('error' in auth) return auth.error;

  const db = scopedPrisma(auth.session);
  const payments = await prisma.transazionePagamento.findMany({
    where: db.transazioneWhere(),
    include: {
      fattura: true,
      preventivo: {
        include: {
          incarico: {
            select: {
              id_incarico: true,
              titolo: true,
              id_cliente: true,
              cliente: { include: { utente: { select: { nome: true, cognome: true } } } },
            },
          },
        },
      },
    },
    orderBy: { data_transazione: 'desc' },
  });

  return jsonOk({ payments });
}
