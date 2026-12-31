import { jsonError, requireAuth } from '@/lib/api-helpers';

export async function PATCH(request: Request) {
  const auth = await requireAuth(request);
  if ('error' in auth) return auth.error;
  return jsonError(
    'Modifica diretta NDA vietata per integrità probatoria (usare /sign o /countersign)',
    403
  );
}

export async function DELETE(request: Request) {
  const auth = await requireAuth(request);
  if ('error' in auth) return auth.error;
  return jsonError(
    'Cancellazione NDA vietata per valore probatorio (Sez. 3.2 & TC-10)',
    403
  );
}
