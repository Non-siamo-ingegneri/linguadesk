import { NextResponse } from 'next/server';
import { clearSessionCookieHeader } from '@/lib/auth/session';
import { verifyOriginHeader } from '@/lib/api-helpers';

export async function POST(request: Request) {
  const originErr = verifyOriginHeader(request);
  if (originErr) return originErr;

  const cookie = clearSessionCookieHeader();
  const response = NextResponse.json({ ok: true });
  response.cookies.set(cookie.name, cookie.value, cookie.options);
  return response;
}
