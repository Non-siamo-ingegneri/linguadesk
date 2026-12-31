import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { hashPassword } from '@/lib/auth/password';
import { checkRateLimit } from '@/lib/auth/rate-limit';
import { createSessionCookieHeader } from '@/lib/auth/session';
import { registerSchema } from '@/lib/validators/schemas';
import { getClientIp, jsonError, verifyOriginHeader } from '@/lib/api-helpers';
import { dispatchNotification } from '@/lib/integrations/email';
import { serializeJson } from '@/lib/serialize';

export async function POST(request: Request) {
  const originErr = verifyOriginHeader(request);
  if (originErr) return originErr;

  const ip = getClientIp(request);
  const rl = checkRateLimit(`register:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Troppe richieste di registrazione. Riprova più tardi.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError('Payload JSON non valido', 400);
  }

  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('Dati di registrazione non validi', 400, parsed.error.flatten());
  }

  const data = parsed.data;
  const emailNorm = data.email.toLowerCase();
  const cfNorm = data.cf_partita_iva.toUpperCase();

  const existing = await prisma.utente.findUnique({ where: { email: emailNorm } });
  if (existing) {
    return jsonError('Email già registrata', 409);
  }

  const existingCf = await prisma.cliente.findUnique({ where: { cf_partita_iva: cfNorm } });
  if (existingCf) {
    return jsonError('Codice Fiscale / Partita IVA già registrato', 409);
  }

  try {
    const passwordHash = await hashPassword(data.password);
    const utente = await prisma.utente.create({
      data: {
        email: emailNorm,
        password_hash: passwordHash,
        nome: data.nome,
        cognome: data.cognome,
        telefono: data.telefono || null,
        attivo: true,
        cliente: {
          create: {
            tipologia_cliente: data.tipologia_cliente,
            ragione_sociale:
              data.tipologia_cliente === 'azienda'
                ? data.ragione_sociale!
                : data.ragione_sociale || null,
            cf_partita_iva: cfNorm,
            indirizzo_fiscale: data.indirizzo_fiscale,
            cap: data.cap,
            citta: data.citta,
            provincia: data.provincia ? data.provincia.toUpperCase() : null,
            nazione: data.nazione,
            codice_sdi_pec: data.codice_sdi_pec || null,
          },
        },
      },
      include: { cliente: true },
    });

    await dispatchNotification(prisma, {
      idUtente: utente.id_utente,
      tipoEvento: 'REGISTRAZIONE_BENVENUTO',
      destinatarioEmail: utente.email,
      oggetto: 'Benvenuto su LinguaDesk',
      corpo: `Gentile ${utente.nome} ${utente.cognome},\n\nil tuo account LinguaDesk è attivo. Puoi prenotare sessioni live e commissionare traduzioni dall'area riservata.`,
    });

    const cookie = await createSessionCookieHeader({
      userId: utente.id_utente,
      role: 'cliente',
      email: utente.email,
      nome: utente.nome,
      cognome: utente.cognome,
    });

    const response = NextResponse.json(
      serializeJson({
        user: {
          id_utente: utente.id_utente,
          email: utente.email,
          nome: utente.nome,
          cognome: utente.cognome,
          role: 'cliente',
          cliente: utente.cliente,
        },
      }),
      { status: 201 }
    );
    response.cookies.set(cookie.name, cookie.value, cookie.options);
    return response;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return jsonError('Email o Codice Fiscale/P.IVA già esistente', 409);
    }
    console.error('Errore registrazione:', err);
    return jsonError('Errore interno durante la registrazione', 500);
  }
}
