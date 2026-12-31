import { prisma } from '@/lib/prisma';
import { adminProfileUpdateSchema } from '@/lib/validators/schemas';
import { jsonError, jsonOk, requireAuth } from '@/lib/api-helpers';

export async function GET(request: Request) {
  const auth = await requireAuth(request, ['mediatrice']);
  if ('error' in auth) return auth.error;

  const utente = await prisma.utente.findUnique({
    where: { id_utente: auth.session.userId },
    select: {
      id_utente: true,
      email: true,
      nome: true,
      cognome: true,
      telefono: true,
      data_registrazione: true,
      attivo: true,
      mediatrice: true,
    },
  });

  if (!utente) return jsonError('Profilo mediatrice non trovato', 404);
  return jsonOk({ profile: utente });
}

export async function PATCH(request: Request) {
  const auth = await requireAuth(request, ['mediatrice']);
  if ('error' in auth) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError('Payload JSON non valido', 400);
  }

  const parsed = adminProfileUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('Dati profilo non validi', 400, parsed.error.flatten());
  }

  const data = parsed.data;
  const updated = await prisma.utente.update({
    where: { id_utente: auth.session.userId },
    data: {
      ...(data.nome !== undefined ? { nome: data.nome } : {}),
      ...(data.cognome !== undefined ? { cognome: data.cognome } : {}),
      ...(data.telefono !== undefined ? { telefono: data.telefono || null } : {}),
      mediatrice: {
        update: {
          ...(data.partita_iva !== undefined ? { partita_iva: data.partita_iva } : {}),
          ...(data.bio_professionale !== undefined
            ? { bio_professionale: data.bio_professionale || null }
            : {}),
          ...(data.lingue_lavoro !== undefined ? { lingue_lavoro: data.lingue_lavoro } : {}),
        },
      },
    },
    select: {
      id_utente: true,
      email: true,
      nome: true,
      cognome: true,
      telefono: true,
      data_registrazione: true,
      attivo: true,
      mediatrice: true,
    },
  });

  return jsonOk({ profile: updated });
}

export async function DELETE(request: Request) {
  const auth = await requireAuth(request, ['mediatrice']);
  if ('error' in auth) return auth.error;

  // Regola non negoziabile (Sez. 3.4 & TC-14): vietata auto-disattivazione della Mediatrice Admin
  return jsonError(
    'Auto-disattivazione account amministratore non consentita',
    403
  );
}
