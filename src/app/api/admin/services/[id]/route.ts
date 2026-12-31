import { prisma } from '@/lib/prisma';
import { serviceBaseSchema } from '@/lib/validators/schemas';
import { jsonError, jsonOk, requireAuth } from '@/lib/api-helpers';

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request, ['mediatrice']);
  if ('error' in auth) return auth.error;

  const { id } = await context.params;
  const serviceId = Number(id);
  if (!Number.isInteger(serviceId) || serviceId <= 0) {
    return jsonError('ID servizio non valido', 400);
  }

  const service = await prisma.servizio.findUnique({ where: { id_servizio: serviceId } });
  if (!service) return jsonError('Servizio non trovato', 404);
  return jsonOk({ service });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request, ['mediatrice']);
  if ('error' in auth) return auth.error;

  const { id } = await context.params;
  const serviceId = Number(id);
  if (!Number.isInteger(serviceId) || serviceId <= 0) {
    return jsonError('ID servizio non valido', 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError('Payload JSON non valido', 400);
  }

  const parsed = serviceBaseSchema.partial().safeParse(body);
  if (!parsed.success) {
    return jsonError('Dati servizio non validi', 400, parsed.error.flatten());
  }

  const existing = await prisma.servizio.findUnique({ where: { id_servizio: serviceId } });
  if (!existing) return jsonError('Servizio non trovato', 404);

  const nextCat = parsed.data.categoria ?? existing.categoria;
  const nextUnit = parsed.data.unita_tariffaria ?? existing.unita_tariffaria;
  if (nextCat === 'sincrono' && !['ora', 'sessione'].includes(nextUnit)) {
    return jsonError('Un servizio sincrono richiede unità tariffaria ora o sessione', 400);
  }
  if (nextCat === 'asincrono' && !['parola', 'cartella'].includes(nextUnit)) {
    return jsonError('Un servizio asincrono richiede unità tariffaria parola o cartella', 400);
  }

  const service = await prisma.servizio.update({
    where: { id_servizio: serviceId },
    data: parsed.data,
  });

  return jsonOk({ service });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request, ['mediatrice']);
  if ('error' in auth) return auth.error;

  const { id } = await context.params;
  const serviceId = Number(id);
  if (!Number.isInteger(serviceId) || serviceId <= 0) {
    return jsonError('ID servizio non valido', 400);
  }

  const existing = await prisma.servizio.findUnique({ where: { id_servizio: serviceId } });
  if (!existing) return jsonError('Servizio non trovato', 404);

  const service = await prisma.servizio.update({
    where: { id_servizio: serviceId },
    data: { attivo: false },
  });

  return jsonOk({ service });
}
