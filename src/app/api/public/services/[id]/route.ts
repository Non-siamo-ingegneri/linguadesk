import { prisma } from '@/lib/prisma';
import { jsonError, jsonOk } from '@/lib/api-helpers';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const serviceId = Number(id);
  if (!Number.isInteger(serviceId) || serviceId <= 0) {
    return jsonError('ID servizio non valido', 400);
  }

  const service = await prisma.servizio.findFirst({
    where: { id_servizio: serviceId, attivo: true },
    select: {
      id_servizio: true,
      nome_servizio: true,
      descrizione: true,
      categoria: true,
      unita_tariffaria: true,
      tariffa_base: true,
      attivo: true,
    },
  });

  if (!service) {
    return jsonError('Servizio non trovato', 404);
  }

  return jsonOk({ service });
}
