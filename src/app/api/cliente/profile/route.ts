import { prisma } from '@/lib/prisma';
import { clearSessionCookieHeader } from '@/lib/auth/session';
import { scopedPrisma } from '@/lib/auth/scoped-prisma';
import { clienteProfileUpdateSchema } from '@/lib/validators/schemas';
import { jsonError, jsonOk, requireAuth } from '@/lib/api-helpers';
import { NextResponse } from 'next/server';
import { serializeJson } from '@/lib/serialize';

export async function GET(request: Request) {
  const auth = await requireAuth(request, ['cliente']);
  if ('error' in auth) return auth.error;

  const db = scopedPrisma(auth.session);
  const utente = await prisma.utente.findFirst({
    where: db.utenteWhere(),
    select: {
      id_utente: true,
      email: true,
      nome: true,
      cognome: true,
      telefono: true,
      data_registrazione: true,
      attivo: true,
      cliente: true,
    },
  });

  if (!utente) return jsonError('Profilo cliente non trovato', 404);
  return jsonOk({ profile: utente });
}

export async function PATCH(request: Request) {
  const auth = await requireAuth(request, ['cliente']);
  if ('error' in auth) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError('Payload JSON non valido', 400);
  }

  const parsed = clienteProfileUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('Dati profilo non validi', 400, parsed.error.flatten());
  }

  const data = parsed.data;
  const current = await prisma.cliente.findUnique({
    where: { id_utente: auth.session.userId },
  });
  if (!current) return jsonError('Profilo cliente non trovato', 404);

  const nextTipologia = data.tipologia_cliente ?? current.tipologia_cliente;
  const nextRagione =
    data.ragione_sociale !== undefined ? data.ragione_sociale : current.ragione_sociale;
  if (nextTipologia === 'azienda' && (!nextRagione || nextRagione.trim().length === 0)) {
    return jsonError('La ragione sociale è obbligatoria per i clienti aziendali', 400);
  }

  const updated = await prisma.utente.update({
    where: { id_utente: auth.session.userId },
    data: {
      ...(data.nome !== undefined ? { nome: data.nome } : {}),
      ...(data.cognome !== undefined ? { cognome: data.cognome } : {}),
      ...(data.telefono !== undefined ? { telefono: data.telefono || null } : {}),
      cliente: {
        update: {
          ...(data.tipologia_cliente !== undefined
            ? { tipologia_cliente: data.tipologia_cliente }
            : {}),
          ...(data.ragione_sociale !== undefined
            ? { ragione_sociale: data.ragione_sociale || null }
            : {}),
          ...(data.indirizzo_fiscale !== undefined
            ? { indirizzo_fiscale: data.indirizzo_fiscale }
            : {}),
          ...(data.cap !== undefined ? { cap: data.cap } : {}),
          ...(data.citta !== undefined ? { citta: data.citta } : {}),
          ...(data.provincia !== undefined
            ? { provincia: data.provincia ? data.provincia.toUpperCase() : null }
            : {}),
          ...(data.nazione !== undefined ? { nazione: data.nazione } : {}),
          ...(data.codice_sdi_pec !== undefined
            ? { codice_sdi_pec: data.codice_sdi_pec || null }
            : {}),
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
      cliente: true,
    },
  });

  return jsonOk({ profile: updated });
}

export async function DELETE(request: Request) {
  const auth = await requireAuth(request, ['cliente']);
  if ('error' in auth) return auth.error;

  await prisma.utente.update({
    where: { id_utente: auth.session.userId },
    data: { attivo: false },
  });

  const cookie = clearSessionCookieHeader();
  const response = NextResponse.json(serializeJson({ ok: true, attivo: false }));
  response.cookies.set(cookie.name, cookie.value, cookie.options);
  return response;
}
