import { NextResponse } from 'next/server';
import { getSession, type SessionPayload, type UserRole } from '@/lib/auth/session';
import { serializeJson } from '@/lib/serialize';

export function jsonOk<T>(data: T, status = 200) {
  return NextResponse.json(serializeJson(data), { status });
}

export function jsonError(message: string, status = 400, details?: unknown) {
  return NextResponse.json(
    details ? { error: message, details } : { error: message },
    { status }
  );
}

/**
 * Controllo CSRF Origin su richieste mutanti (OWASP A05).
 */
export function verifyOriginHeader(request?: Request): NextResponse | null {
  if (!request) return null;
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return null;

  const origin = request.headers.get('origin');
  if (!origin) return null;

  try {
    const originHost = new URL(origin).host.toLowerCase();
    const requestHost = (
      request.headers.get('host') || new URL(request.url).host
    ).toLowerCase();
    const configuredHost = process.env.NEXT_PUBLIC_APP_URL
      ? new URL(process.env.NEXT_PUBLIC_APP_URL).host.toLowerCase()
      : null;

    if (originHost !== requestHost && originHost !== configuredHost) {
      return jsonError('Origine richiesta non autorizzata (CSRF)', 403);
    }
  } catch {
    return jsonError('Header Origin non valido', 403);
  }
  return null;
}

export async function requireAuth(
  request?: Request,
  allowedRoles?: UserRole[]
): Promise<{ session: SessionPayload } | { error: NextResponse }> {
  const originErr = verifyOriginHeader(request);
  if (originErr) return { error: originErr };

  const session = await getSession(request);
  if (!session) {
    return { error: jsonError('Autenticazione richiesta', 401) };
  }
  if (allowedRoles && !allowedRoles.includes(session.role)) {
    return { error: jsonError('Accesso non autorizzato per questo ruolo', 403) };
  }
  return { session };
}

/**
 * Estrae l'IP del client dando priorità a X-Real-IP (impostato da Nginx)
 * oppure all'ultimo hop di X-Forwarded-For per prevenire spoofing.
 */
export function getClientIp(request: Request): string {
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp && /^[0-9a-fA-F:.]+$/.test(realIp)) {
    return realIp.slice(0, 45);
  }
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const parts = forwarded
      .split(',')
      .map((s) => s.trim())
      .filter((s) => /^[0-9a-fA-F:.]+$/.test(s));
    if (parts.length > 0) {
      return parts[parts.length - 1].slice(0, 45);
    }
  }
  return '127.0.0.1';
}

export function sanitizeFilenameForHeader(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 140) || 'file';
}

export function buildDownloadHeaders(
  filename: string,
  contentType: string,
  options?: { inline?: boolean; sha256?: string }
): Record<string, string> {
  const safe = sanitizeFilenameForHeader(filename);
  const disposition = options?.inline ? 'inline' : 'attachment';
  return {
    'Content-Type': contentType,
    'Content-Disposition': `${disposition}; filename="${safe}"`,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store, private',
    ...(options?.sha256 ? { 'X-Content-SHA256': options.sha256 } : {}),
  };
}
