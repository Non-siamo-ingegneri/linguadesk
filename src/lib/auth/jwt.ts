import { SignJWT, jwtVerify } from 'jose';

export type UserRole = 'cliente' | 'mediatrice';

export interface SessionPayload {
  userId: number;
  role: UserRole;
  email: string;
  nome: string;
  cognome: string;
}

export const SESSION_COOKIE_NAME = 'linguadesk_session';

function getSecretKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.trim().length < 16) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('AUTH_SECRET obbligatoria in produzione (minimo 16 caratteri)');
    }
    return new TextEncoder().encode(
      'linguadesk_local_dev_secret_only_not_for_production_2026'
    );
  }
  return new TextEncoder().encode(secret);
}

export async function signSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({
    userId: payload.userId,
    role: payload.role,
    email: payload.email,
    nome: payload.nome,
    cognome: payload.cognome,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(getSecretKey());
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    if (
      typeof payload.userId !== 'number' ||
      (payload.role !== 'cliente' && payload.role !== 'mediatrice') ||
      typeof payload.email !== 'string'
    ) {
      return null;
    }
    return {
      userId: payload.userId,
      role: payload.role,
      email: payload.email,
      nome: typeof payload.nome === 'string' ? payload.nome : '',
      cognome: typeof payload.cognome === 'string' ? payload.cognome : '',
    };
  } catch {
    return null;
  }
}

export async function signPasswordResetToken(
  userId: number,
  email: string,
  pwdFp: string
): Promise<string> {
  return new SignJWT({ purpose: 'password_reset', userId, email, pwdFp })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(getSecretKey());
}

export async function verifyPasswordResetToken(
  token: string
): Promise<{ userId: number; email: string; pwdFp: string } | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    if (
      payload.purpose !== 'password_reset' ||
      typeof payload.userId !== 'number' ||
      typeof payload.email !== 'string' ||
      typeof payload.pwdFp !== 'string' ||
      payload.pwdFp.length < 8
    ) {
      return null;
    }
    return { userId: payload.userId, email: payload.email, pwdFp: payload.pwdFp };
  } catch {
    return null;
  }
}
