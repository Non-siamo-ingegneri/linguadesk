import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { scopedPrisma } from '@/lib/auth/scoped-prisma';
import { signWebhookPayload } from '@/lib/integrations/payment';
import { POST as webhookPost } from '@/app/api/webhooks/payment/route';
import { jsonError, requireAuth } from '@/lib/api-helpers';

const simulateSchema = z.object({
  id_transazione: z.coerce.number().int().positive(),
  outcome: z.enum(['succeeded', 'failed', 'refunded']).default('succeeded'),
  release_hold: z.boolean().optional(),
});

export async function POST(request: Request) {
  // Guardia CRIT-01: endpoint sandbox abilitato solo in modalità locale mock (fail-closed in prod)
  const stripeKey = process.env.STRIPE_SECRET_KEY;
  const isMockGateway =
    process.env.NODE_ENV === 'production'
      ? Boolean(stripeKey && stripeKey.startsWith('sk_local_mock'))
      : (stripeKey ?? 'sk_local_mock').startsWith('sk_local_mock');
  if (!isMockGateway) {
    return jsonError('Simulatore pagamenti disabilitato con gateway reale', 403);
  }

  const auth = await requireAuth(request);
  if ('error' in auth) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError('Payload JSON non valido', 400);
  }

  const parsed = simulateSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('Dati simulazione pagamento non validi', 400, parsed.error.flatten());
  }

  // Guardia CRIT-01: un cliente non può mai simulare rimborsi né forzare release_hold
  if (
    auth.session.role === 'cliente' &&
    (parsed.data.outcome === 'refunded' || parsed.data.release_hold === true)
  ) {
    return jsonError(
      'Operazione riservata al gateway/amministratore',
      403
    );
  }

  const db = scopedPrisma(auth.session);
  const tx = await prisma.transazionePagamento.findFirst({
    where: db.transazioneWhere({ id_transazione: parsed.data.id_transazione }),
  });

  if (!tx) {
    return jsonError('Transazione non trovata o accesso negato', 404);
  }

  const eventType =
    parsed.data.outcome === 'succeeded'
      ? 'payment.succeeded'
      : parsed.data.outcome === 'failed'
        ? 'payment.failed'
        : 'payment.refunded';

  const gatewayId = tx.id_gateway_esterno ?? `gw_sim_${tx.id_transazione}`;
  const rawPayload = JSON.stringify({
    id_gateway_esterno: gatewayId,
    id_transazione: tx.id_transazione,
    event_type: eventType,
    ...(parsed.data.release_hold ? { release_hold: true } : {}),
  });

  // Inoltra sempre attraverso l'endpoint webhook HMAC reale
  const signature = signWebhookPayload(rawPayload);
  return webhookPost(
    new Request('http://localhost/api/webhooks/payment', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-linguadesk-signature': signature,
      },
      body: rawPayload,
    })
  );
}
