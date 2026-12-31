import { prisma } from '@/lib/prisma';
import { availabilityUpdateSchema } from '@/lib/validators/schemas';
import { jsonError, jsonOk, requireAuth } from '@/lib/api-helpers';

class HttpError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request, ['mediatrice']);
  if ('error' in auth) return auth.error;

  const { id } = await context.params;
  const slotId = Number(id);
  if (!Number.isInteger(slotId) || slotId <= 0) {
    return jsonError('ID disponibilità non valido', 400);
  }

  const slot = await prisma.disponibilita.findUnique({ where: { id_disponibilita: slotId } });
  if (!slot) return jsonError('Slot non trovato', 404);
  return jsonOk({ slot });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request, ['mediatrice']);
  if ('error' in auth) return auth.error;

  const { id } = await context.params;
  const slotId = Number(id);
  if (!Number.isInteger(slotId) || slotId <= 0) {
    return jsonError('ID disponibilità non valido', 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError('Payload JSON non valido', 400);
  }

  const parsed = availabilityUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('Dati aggiornamento slot non validi', 400, parsed.error.flatten());
  }

  try {
    const slot = await prisma.$transaction(async (tx) => {
      // Lock FOR UPDATE sullo slot per serializzare contro POST /api/bookings
      await tx.$queryRaw`
        SELECT id_disponibilita FROM DISPONIBILITA WHERE id_disponibilita = ${slotId} FOR UPDATE
      `;
      const existing = await tx.disponibilita.findUnique({ where: { id_disponibilita: slotId } });
      if (!existing) throw new HttpError('Slot non trovato', 404);

      if (existing.stato_slot === 'prenotato') {
        throw new HttpError('Impossibile modificare uno slot già prenotato', 409);
      }

      const nextStart = parsed.data.data_inizio ?? existing.data_inizio;
      const nextEnd = parsed.data.data_fine ?? existing.data_fine;
      if (nextEnd <= nextStart) {
        throw new HttpError('data_fine deve essere successiva a data_inizio', 400);
      }

      return tx.disponibilita.update({
        where: { id_disponibilita: slotId },
        data: parsed.data,
      });
    });

    return jsonOk({ slot });
  } catch (err) {
    if (err instanceof HttpError) return jsonError(err.message, err.status);
    return jsonError('Errore aggiornamento slot', 500);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request, ['mediatrice']);
  if ('error' in auth) return auth.error;

  const { id } = await context.params;
  const slotId = Number(id);
  if (!Number.isInteger(slotId) || slotId <= 0) {
    return jsonError('ID disponibilità non valido', 400);
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id_disponibilita FROM DISPONIBILITA WHERE id_disponibilita = ${slotId} FOR UPDATE
      `;
      const existing = await tx.disponibilita.findUnique({
        where: { id_disponibilita: slotId },
        include: { _count: { select: { prenotazioni: true } } },
      });
      if (!existing) throw new HttpError('Slot non trovato', 404);

      // Regola Sez. 3.4 & TC-14: DP consentita SOLO su slot 'libero' (e senza storico prenotazioni)
      if (existing.stato_slot !== 'libero') {
        throw new HttpError(
          'Eliminazione fisica (DP) consentita solo per slot in stato libero',
          409
        );
      }
      if (existing._count.prenotazioni > 0) {
        throw new HttpError(
          'Lo slot possiede prenotazioni storiche collegate: usare il blocco logico',
          409
        );
      }

      await tx.disponibilita.delete({ where: { id_disponibilita: slotId } });
    });

    return jsonOk({ deleted: true, id_disponibilita: slotId });
  } catch (err) {
    if (err instanceof HttpError) return jsonError(err.message, err.status);
    return jsonError('Errore eliminazione slot', 500);
  }
}
