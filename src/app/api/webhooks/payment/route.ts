import { z } from 'zod';
import { verifyWebhookSignature } from '@/lib/integrations/payment';
import { processPaymentWebhook } from '@/lib/billing/payment-processor';
import { jsonError, jsonOk } from '@/lib/api-helpers';

const webhookSchema = z.object({
  id_gateway_esterno: z.string().trim().min(2).max(100),
  event_type: z.enum(['payment.succeeded', 'payment.failed', 'payment.refunded']),
  id_transazione: z.coerce.number().int().positive().optional(),
  codice_ricevuta: z.string().trim().max(80).optional(),
  metodo_pagamento: z.string().trim().max(30).optional(),
  release_hold: z.boolean().optional(),
});

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature =
    request.headers.get('x-linguadesk-signature') ||
    request.headers.get('stripe-signature');

  if (!verifyWebhookSignature(rawBody, signature)) {
    return jsonError('Firma HMAC webhook non valida', 401);
  }

  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return jsonError('Payload JSON webhook non valido', 400);
  }

  const parsed = webhookSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('Struttura evento webhook non valida', 400, parsed.error.flatten());
  }

  const result = await processPaymentWebhook(parsed.data);
  if (!result.found) {
    return jsonError('Transazione associata non trovata', 404);
  }
  if ('rejected' in result && result.rejected) {
    return jsonError(result.reason, 409);
  }

  return jsonOk(result);
}
