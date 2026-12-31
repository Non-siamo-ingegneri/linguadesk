import { prisma } from '@/lib/prisma';
import { availabilityCreateSchema } from '@/lib/validators/schemas';
import { jsonError, jsonOk, requireAuth } from '@/lib/api-helpers';

export async function GET(request: Request) {
  const auth = await requireAuth(request, ['mediatrice']);
  if ('error' in auth) return auth.error;

  const slots = await prisma.disponibilita.findMany({
    orderBy: { data_inizio: 'asc' },
    include: {
      prenotazioni: {
        select: {
          id_incarico: true,
          stato_prenotazione: true,
          incarico: { select: { titolo: true } },
        },
      },
    },
  });

  return jsonOk({ slots });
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

  const parsed = availabilityCreateSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('Dati disponibilità non validi', 400, parsed.error.flatten());
  }

  const { data_inizio, data_fine, stato_slot, repeat_weeks } = parsed.data;
  if (data_fine <= data_inizio) {
    return jsonError('data_fine deve essere successiva a data_inizio', 400);
  }

  const createdSlots = [];
  for (let w = 0; w < repeat_weeks; w++) {
    const start = new Date(data_inizio.getTime() + w * 7 * 86400000);
    const end = new Date(data_fine.getTime() + w * 7 * 86400000);
    const slot = await prisma.disponibilita.create({
      data: {
        data_inizio: start,
        data_fine: end,
        stato_slot,
        id_mediatrice: auth.session.userId,
      },
    });
    createdSlots.push(slot);
  }

  return jsonOk({ slots: createdSlots }, 201);
}
