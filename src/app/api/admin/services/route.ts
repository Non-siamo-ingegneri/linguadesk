import { prisma } from '@/lib/prisma';
import { serviceSchema } from '@/lib/validators/schemas';
import { jsonError, jsonOk, requireAuth } from '@/lib/api-helpers';

export async function GET(request: Request) {
  const auth = await requireAuth(request, ['mediatrice']);
  if ('error' in auth) return auth.error;

  const services = await prisma.servizio.findMany({
    orderBy: [{ attivo: 'desc' }, { categoria: 'asc' }, { nome_servizio: 'asc' }],
  });
  return jsonOk({ services });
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

  const parsed = serviceSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('Dati servizio non validi', 400, parsed.error.flatten());
  }

  const service = await prisma.servizio.create({
    data: {
      ...parsed.data,
      descrizione: parsed.data.descrizione || null,
      id_mediatrice: auth.session.userId,
    },
  });

  return jsonOk({ service }, 201);
}
