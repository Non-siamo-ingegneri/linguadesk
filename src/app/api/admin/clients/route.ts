import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { hashPassword } from '@/lib/auth/password';
import { registerSchema } from '@/lib/validators/schemas';
import { jsonError, jsonOk, requireAuth } from '@/lib/api-helpers';

export async function GET(request: Request) {
  const auth = await requireAuth(request, ['mediatrice']);
  if ('error' in auth) return auth.error;

  const { searchParams } = new URL(request.url);
  const q = searchParams.get('q')?.trim();
  const tipologia = searchParams.get('tipologia');
  const nazione = searchParams.get('nazione')?.trim();
  const attivoParam = searchParams.get('attivo');

  const clients = await prisma.cliente.findMany({
    where: {
      ...(tipologia === 'privato' || tipologia === 'azienda' ? { tipologia_cliente: tipologia } : {}),
      ...(nazione ? { nazione } : {}),
      ...(attivoParam === 'true' || attivoParam === 'false'
        ? { utente: { attivo: attivoParam === 'true' } }
        : {}),
      ...(q
        ? {
            OR: [
              { ragione_sociale: { contains: q } },
              { cf_partita_iva: { contains: q } },
              { citta: { contains: q } },
              { utente: { nome: { contains: q } } },
              { utente: { cognome: { contains: q } } },
              { utente: { email: { contains: q } } },
            ],
          }
        : {}),
    },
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
      _count: { select: { incarichi: true } },
    },
    orderBy: { utente: { data_registrazione: 'desc' } },
  });

  return jsonOk({ clients });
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

  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('Dati cliente non validi', 400, parsed.error.flatten());
  }

  const data = parsed.data;
  try {
    const passwordHash = await hashPassword(data.password);
    const created = await prisma.utente.create({
      data: {
        email: data.email.toLowerCase(),
        password_hash: passwordHash,
        nome: data.nome,
        cognome: data.cognome,
        telefono: data.telefono || null,
        attivo: true,
        cliente: {
          create: {
            tipologia_cliente: data.tipologia_cliente,
            ragione_sociale: data.tipologia_cliente === 'azienda' ? data.ragione_sociale! : null,
            cf_partita_iva: data.cf_partita_iva.toUpperCase(),
            indirizzo_fiscale: data.indirizzo_fiscale,
            cap: data.cap,
            citta: data.citta,
            provincia: data.provincia ? data.provincia.toUpperCase() : null,
            nazione: data.nazione,
            codice_sdi_pec: data.codice_sdi_pec || null,
          },
        },
      },
      include: {
        cliente: true,
      },
    });

    return jsonOk(
      {
        client: {
          ...created.cliente,
          utente: {
            id_utente: created.id_utente,
            email: created.email,
            nome: created.nome,
            cognome: created.cognome,
            telefono: created.telefono,
            attivo: created.attivo,
            data_registrazione: created.data_registrazione,
          },
        },
      },
      201
    );
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return jsonError('Email o Codice Fiscale/P.IVA già esistente', 409);
    }
    return jsonError('Errore creazione cliente', 500);
  }
}
