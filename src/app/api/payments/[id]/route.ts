import { jsonError, requireAuth } from '@/lib/api-helpers';

// Integrità contabile (Sez. 3.4 & TC-12): transazioni in sola lettura post-creazione/webhook
export async function PATCH(request: Request) {
  const auth = await requireAuth(request);
  if ('error' in auth) return auth.error;
  return jsonError(
    'Modifica manuale delle transazioni di pagamento non consentita',
    403
  );
}

export async function DELETE(request: Request) {
  const auth = await requireAuth(request);
  if ('error' in auth) return auth.error;
  return jsonError(
    'Eliminazione delle transazioni di pagamento vietata per integrità contabile',
    403
  );
}
