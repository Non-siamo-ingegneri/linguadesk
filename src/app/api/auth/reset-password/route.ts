import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { hashPassword } from '@/lib/auth/password';
import { signPasswordResetToken, verifyPasswordResetToken } from '@/lib/auth/jwt';
import { checkRateLimit } from '@/lib/auth/rate-limit';
import { resetPasswordConfirmSchema, resetPasswordSchema } from '@/lib/validators/schemas';
import { getClientIp, jsonError, jsonOk, verifyOriginHeader } from '@/lib/api-helpers';
import { dispatchNotification } from '@/lib/integrations/email';

function passwordFingerprint(passwordHash: string): string {
  return crypto.createHash('sha256').update(passwordHash).digest('hex').slice(0, 16);
}

export async function POST(request: Request) {
  const originErr = verifyOriginHeader(request);
  if (originErr) return originErr;

  const ip = getClientIp(request);
  const rl = checkRateLimit(`reset:${ip}`, 5, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Troppe richieste di recupero password.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError('Payload JSON non valido', 400);
  }

  const parsed = resetPasswordSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('Email non valida', 400, parsed.error.flatten());
  }

  const utente = await prisma.utente.findUnique({
    where: { email: parsed.data.email.toLowerCase() },
  });

  if (utente && utente.attivo) {
    const token = await signPasswordResetToken(
      utente.id_utente,
      utente.email,
      passwordFingerprint(utente.password_hash)
    );
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
    const resetLink = `${appUrl}/auth/reset-password?token=${encodeURIComponent(token)}`;

    await dispatchNotification(prisma, {
      idUtente: utente.id_utente,
      tipoEvento: 'RECUPERO_PASSWORD',
      destinatarioEmail: utente.email,
      oggetto: 'Ripristino password — LinguaDesk',
      corpo: `Gentile ${utente.nome},\n\nusa il seguente link monouso (valido 1 ora) per reimpostare la tua password:\n${resetLink}`,
    });
  }

  return jsonOk({
    ok: true,
    message: 'Se l’indirizzo è registrato, riceverai il link di ripristino via email.',
  });
}

export async function PATCH(request: Request) {
  const originErr = verifyOriginHeader(request);
  if (originErr) return originErr;

  const ip = getClientIp(request);
  const rl = checkRateLimit(`reset-confirm:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Troppi tentativi di conferma reset password.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError('Payload JSON non valido', 400);
  }

  const parsed = resetPasswordConfirmSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('Token o nuova password non validi', 400, parsed.error.flatten());
  }

  const claims = await verifyPasswordResetToken(parsed.data.token);
  if (!claims) {
    return jsonError('Token di ripristino scaduto o non valido', 401);
  }

  const utente = await prisma.utente.findUnique({
    where: { id_utente: claims.userId },
  });
  if (!utente || !utente.attivo || utente.email !== claims.email) {
    return jsonError('Account non valido o disattivato', 404);
  }

  // Vincolo monouso: verifica fingerprint dell'hash password corrente (cambia subito dopo il reset)
  const expectedFp = passwordFingerprint(utente.password_hash);
  const a = Buffer.from(claims.pwdFp, 'utf8');
  const b = Buffer.from(expectedFp, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return jsonError('Token di ripristino già utilizzato o non più valido', 401);
  }

  const newHash = await hashPassword(parsed.data.password);
  const updated = await prisma.utente.updateMany({
    where: { id_utente: utente.id_utente, password_hash: utente.password_hash },
    data: { password_hash: newHash },
  });
  if (updated.count === 0) {
    return jsonError('Token di ripristino già utilizzato', 401);
  }

  return jsonOk({ ok: true, message: 'Password aggiornata con successo.' });
}
