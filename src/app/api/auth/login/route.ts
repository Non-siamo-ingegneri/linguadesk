import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { verifyPassword } from '@/lib/auth/password';
import { checkRateLimit } from '@/lib/auth/rate-limit';
import { createSessionCookieHeader, type UserRole } from '@/lib/auth/session';
import { loginSchema } from '@/lib/validators/schemas';
import { getClientIp, jsonError, verifyOriginHeader } from '@/lib/api-helpers';

const DUMMY_BCRYPT_HASH =
  '$2b$12$C6UzMDM.H6dfI/f/IKxGhu6j8f3u9vT5F4T1p.qR8Y1rT2V3w4X5y';

export async function POST(request: Request) {
  const originErr = verifyOriginHeader(request);
  if (originErr) return originErr;

  const ip = getClientIp(request);
  const rl = checkRateLimit(`login:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Troppi tentativi di accesso. Riprova più tardi.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError('Payload JSON non valido', 400);
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('Credenziali non valide', 400, parsed.error.flatten());
  }

  const emailNorm = parsed.data.email.toLowerCase();
  const utente = await prisma.utente.findUnique({
    where: { email: emailNorm },
    include: {
      mediatrice: { select: { id_utente: true } },
      cliente: { select: { id_utente: true } },
    },
  });

  if (!utente || !utente.attivo) {
    await verifyPassword(parsed.data.password, DUMMY_BCRYPT_HASH);
    return jsonError('Credenziali errate o account disattivato', 401);
  }

  const valid = await verifyPassword(parsed.data.password, utente.password_hash);
  if (!valid) {
    return jsonError('Credenziali errate o account disattivato', 401);
  }

  const role: UserRole = utente.mediatrice ? 'mediatrice' : 'cliente';
  const cookie = await createSessionCookieHeader({
    userId: utente.id_utente,
    role,
    email: utente.email,
    nome: utente.nome,
    cognome: utente.cognome,
  });

  const response = NextResponse.json({
    user: {
      id_utente: utente.id_utente,
      email: utente.email,
      nome: utente.nome,
      cognome: utente.cognome,
      role,
    },
  });
  response.cookies.set(cookie.name, cookie.value, cookie.options);
  return response;
}
