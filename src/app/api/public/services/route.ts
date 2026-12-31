import { prisma } from '@/lib/prisma';
import { jsonOk } from '@/lib/api-helpers';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const categoria = searchParams.get('categoria');
  const q = searchParams.get('q')?.trim();

  const services = await prisma.servizio.findMany({
    where: {
      attivo: true,
      ...(categoria === 'sincrono' || categoria === 'asincrono' ? { categoria } : {}),
      ...(q
        ? {
            OR: [
              { nome_servizio: { contains: q } },
              { descrizione: { contains: q } },
            ],
          }
        : {}),
    },
    select: {
      id_servizio: true,
      nome_servizio: true,
      descrizione: true,
      categoria: true,
      unita_tariffaria: true,
      tariffa_base: true,
      attivo: true,
    },
    orderBy: [{ categoria: 'asc' }, { nome_servizio: 'asc' }],
  });

  return jsonOk({ services });
}
