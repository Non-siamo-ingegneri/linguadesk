import { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE_NAME, verifySessionToken } from '@/lib/auth/jwt';

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isClienteRoute = pathname.startsWith('/cliente');
  const isAdminRoute = pathname.startsWith('/admin');

  if (!isClienteRoute && !isAdminRoute) {
    return NextResponse.next();
  }

  const nextPath = `${pathname}${request.nextUrl.search}`;
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!token) {
    const loginUrl = new URL('/auth/login', request.url);
    loginUrl.searchParams.set('next', nextPath);
    return NextResponse.redirect(loginUrl);
  }

  const session = await verifySessionToken(token);
  if (!session) {
    const loginUrl = new URL('/auth/login', request.url);
    loginUrl.searchParams.set('next', nextPath);
    return NextResponse.redirect(loginUrl);
  }

  if (isClienteRoute && session.role !== 'cliente') {
    return NextResponse.redirect(new URL('/admin/dashboard', request.url));
  }

  if (isAdminRoute && session.role !== 'mediatrice') {
    return NextResponse.redirect(new URL('/cliente/dashboard', request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/cliente/:path*', '/admin/:path*'],
};
