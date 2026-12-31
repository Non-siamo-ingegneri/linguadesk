import { getSession } from '@/lib/auth/session';
import { jsonError, jsonOk } from '@/lib/api-helpers';

export async function GET(request: Request) {
  const session = await getSession(request);
  if (!session) {
    return jsonError('Non autenticato', 401);
  }
  return jsonOk({ user: session });
}
