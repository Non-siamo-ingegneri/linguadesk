import { prisma } from '@/lib/prisma';
import { jsonOk } from '@/lib/api-helpers';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const fromParam = searchParams.get('from');
  const toParam = searchParams.get('to');

  const fromDate = fromParam ? new Date(fromParam) : new Date();
  const toDate = toParam ? new Date(toParam) : undefined;

  const slots = await prisma.disponibilita.findMany({
    where: {
      stato_slot: 'libero',
      data_inizio: {
        gte: Number.isNaN(fromDate.getTime()) ? new Date() : fromDate,
        ...(toDate && !Number.isNaN(toDate.getTime()) ? { lte: toDate } : {}),
      },
    },
    select: {
      id_disponibilita: true,
      data_inizio: true,
      data_fine: true,
      stato_slot: true,
    },
    orderBy: { data_inizio: 'asc' },
  });

  return jsonOk({ slots });
}
