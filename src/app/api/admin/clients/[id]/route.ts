import { prisma } from '@/lib/prisma';
import { clienteProfileUpdateSchema } from '@/lib/validators/schemas';
import { jsonError, jsonOk, requireAuth } from '@/lib/api-helpers';

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request, ['mediatrice']);
  if ('error' in auth) return auth.error;

  const { id } = await context.params;
  const clientId = Number(id);
  if (!Number.isInteger(clientId) || clientId <= 0) {
    return jsonError('ID cliente non valido', 400);
  }

  const client = await prisma.cliente.findUnique({
    where: { id_utente: clientId },
    include: {
      utente: {
        select: {
          id_utente: true,
          email: true,
          nome: true,
          cognome: true,
          telefono: true,
          data_registrazione: true,
          attivo: true,
        },
      },
      incarichi: {
        include: {
          servizio: true,
          prenotazione: true,
          traduzione: true,
          preventivi: true,
        },
        orderBy: { data_creazione: 'desc' },
      },
    },
  });

  if (!client) return jsonError('Cliente non trovato', 404);
  return jsonOk({ client });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request, ['mediatrice']);
  if ('error' in auth) return auth.error;

  const { id } = await context.params;
  const clientId = Number(id);
  if (!Number.isInteger(clientId) || clientId <= 0) {
    return jsonError('ID cliente non valido', 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError('Payload JSON non valido', 400);
  }

  const parsed = clienteProfileUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('Dati aggiornamento non validi', 400, parsed.error.flatten());
  }

  const existing = await prisma.cliente.findUnique({ where: { id_utente: clientId } });
  if (!existing) return jsonError('Cliente non trovato', 404);

  const data = parsed.data;
  const nextTipologia = data.tipologia_cliente ?? existing.tipologia_cliente;
  const nextRagione =
    data.ragione_sociale !== undefined ? data.ragione_sociale : existing.ragione_sociale;
  if (nextTipologia === 'azienda' && (!nextRagione || nextRagione.trim().length === 0)) {
    return jsonError('La ragione sociale è obbligatoria per i clienti aziendali', 400);
  }

  // select esplicito: mai esporre password_hash (CRIT-03)
  const updated = await prisma.utente.update({
    where: { id_utente: clientId },
    data: {
      ...(data.nome !== undefined ? { nome: data.nome } : {}),
      ...(data.cognome !== undefined ? { cognome: data.cognome } : {}),
      ...(data.telefono !== undefined ? { telefono: data.telefono || null } : {}),
      ...(data.attivo !== undefined ? { attivo: data.attivo } : {}),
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

  return jsonOk({ client: updated });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request, ['mediatrice']);
  if ('error' in auth) return auth.error;

  const { id } = await context.params;
  const clientId = Number(id);
  if (!Number.isInteger(clientId) || clientId <= 0) {
    return jsonError('ID cliente non valido', 400);
  }

  if (clientId === auth.session.userId) {
    return jsonError('Auto-disattivazione amministratore vietata', 403);
  }

  const client = await prisma.cliente.findUnique({ where: { id_utente: clientId } });
  if (!client) return jsonError('Cliente non trovato', 404);

  const updated = await prisma.utente.update({
    where: { id_utente: clientId },
    data: { attivo: false },
    select: { id_utente: true, attivo: true },
  });

  return jsonOk({ client: updated });
}
