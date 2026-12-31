import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import {
  SESSION_COOKIE_NAME,
  SessionPayload,
  UserRole,
  signSessionToken,
  verifySessionToken,
} from './jwt';

export type { SessionPayload, UserRole };

function isSecureCookie(): boolean {
  return process.env.NODE_ENV === 'production' && process.env.ALLOW_INSECURE_COOKIE !== 'true';
}

export async function getSession(request?: Request): Promise<SessionPayload | null> {
  let token: string | undefined;

  if (request) {
    const authHeader = request.headers.get('authorization');
    if (authHeader?.startsWith('Bearer ')) {
      token = authHeader.slice(7);
    } else {
      const cookieHeader = request.headers.get('cookie') ?? '';
      const match = cookieHeader
        .split(';')
        .map((c) => c.trim())
        .find((c) => c.startsWith(`${SESSION_COOKIE_NAME}=`));
      if (match) {
        try {
          token = decodeURIComponent(match.split('=').slice(1).join('='));
        } catch {
          return null;
        }
      }
    }
  } else {
    const cookieStore = await cookies();
    token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  }

  if (!token) return null;

  const payload = await verifySessionToken(token);
  if (!payload) return null;

  const utente = await prisma.utente.findUnique({
    where: { id_utente: payload.userId },
    select: { id_utente: true, attivo: true, mediatrice: { select: { id_utente: true } } },
  });

  if (!utente || !utente.attivo) return null;
  const actualRole: UserRole = utente.mediatrice ? 'mediatrice' : 'cliente';
  if (actualRole !== payload.role) return null;

  return payload;
}

export async function createSessionCookieHeader(payload: SessionPayload) {
  const token = await signSessionToken(payload);
  return {
    name: SESSION_COOKIE_NAME,
    value: token,
    options: {
      httpOnly: true,
      secure: isSecureCookie(),
      sameSite: 'lax' as const,
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    },
  };
}

export function clearSessionCookieHeader() {
  return {
    name: SESSION_COOKIE_NAME,
    value: '',
    options: {
      httpOnly: true,
      secure: isSecureCookie(),
      sameSite: 'lax' as const,
      path: '/',
      maxAge: 0,
    },
  };
}
