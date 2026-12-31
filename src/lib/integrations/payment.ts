import crypto from 'crypto';

export function getWebhookSecret(): string {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || secret.trim().length < 8) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('STRIPE_WEBHOOK_SECRET obbligatoria in produzione');
    }
    return 'whsec_local_linguadesk_dev';
  }
  return secret;
}

export function signWebhookPayload(rawBody: string, secret = getWebhookSecret()): string {
  return crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
}

/**
 * Supporta header hex puro, `sha256=<hex>` e formato Stripe `t=<ts>,v1=<hex>`.
 */
export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  secret = getWebhookSecret()
): boolean {
  if (!signatureHeader) return false;

  const trimmed = signatureHeader.trim();
  let candidate = '';
  let signedContent = rawBody;

  if (trimmed.includes('v1=')) {
    const parts = Object.fromEntries(
      trimmed.split(',').map((kv) => {
        const [k, ...rest] = kv.trim().split('=');
        return [k, rest.join('=')];
      })
    );
    if (!parts.t || !parts.v1) return false;
    candidate = parts.v1;
    signedContent = `${parts.t}.${rawBody}`;
  } else {
    candidate = trimmed.replace(/^sha256=/i, '').trim();
  }

  const expected = signWebhookPayload(signedContent, secret);
  if (candidate.length !== expected.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(candidate, 'utf8'), Buffer.from(expected, 'utf8'));
  } catch {
    return false;
  }
}

export interface CheckoutSessionResult {
  checkoutUrl: string;
  gatewaySessionId: string;
}

export function createLocalCheckoutSession(transactionId: number): CheckoutSessionResult {
  const gatewaySessionId = `gw_local_tx_${transactionId}_${crypto.randomBytes(6).toString('hex')}`;
  return {
    checkoutUrl: `/cliente/pagamenti/checkout/${transactionId}`,
    gatewaySessionId,
  };
}
