import { prisma } from '@/lib/prisma';
import { jsonError, jsonOk } from '@/lib/api-helpers';

export async function GET() {
  const mediatrice = await prisma.mediatrice.findFirst({
    select: {
      bio_professionale: true,
      lingue_lavoro: true,
      utente: {
        select: {
          nome: true,
          cognome: true,
          email: true,
          telefono: true,
        },
      },
    },
  });

  if (!mediatrice) {
    return jsonError('Profilo mediatrice non trovato', 404);
  }

  return jsonOk({ profile: mediatrice });
}
