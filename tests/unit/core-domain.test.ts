import { Readable } from 'stream';
import { describe, expect, it } from 'vitest';
import {
  calculateQuoteFromNet,
  calculateQuoteFromUnit,
  formatSequentialCode,
  roundEur,
} from '@/lib/billing/calculator';
import {
  canClientEditNotes,
  canTransitionWorkflow,
  isTerminalWorkflowState,
} from '@/lib/domain/workflow';
import {
  getBookingCancelLimitHours,
  isWithinBookingChangeWindow,
} from '@/lib/domain/booking-policy';
import {
  computeSha256,
  decryptBufferAes256Gcm,
  decryptStreamAes256Gcm,
  encryptBufferAes256Gcm,
  encryptStreamAes256Gcm,
  getMasterKey,
  verifyAndDecrypt,
} from '@/lib/crypto/aes';
import {
  adminProfileUpdateSchema,
  analyticsQuerySchema,
  bcp47Schema,
  bookingCreateSchema,
  cfPartitaIvaSchema,
  clienteProfileUpdateSchema,
  ndaSignSchema,
  registerSchema,
  serviceSchema,
  translationCreateSchema,
} from '@/lib/validators/schemas';
import {
  createLocalCheckoutSession,
  getWebhookSecret,
  signWebhookPayload,
  verifyWebhookSignature,
} from '@/lib/integrations/payment';
import { checkRateLimit, resetRateLimitStore } from '@/lib/auth/rate-limit';
import { scopedPrisma } from '@/lib/auth/scoped-prisma';
import { localDateTimeToIso, toLocalDateTimeInput } from '@/lib/datetime';

const TEST_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

describe('Billing & Quote Calculator', () => {
  it('calcola correttamente imponibile, IVA 22% e totale in EUR', () => {
    const res = calculateQuoteFromUnit(0.12, 1250, 22);
    expect(res).toEqual({
      importo_netto: 150,
      aliquota_iva: 22,
      importo_iva: 33,
      importo_totale: 183,
    });
    expect(roundEur(10.005)).toBe(10.01);
    expect(calculateQuoteFromNet(100, 0).importo_totale).toBe(100);
    expect(formatSequentialCode('FAT', 2026, 7)).toBe('FAT-2026-0007');
  });
});

describe('Workflow State Machine & Booking Policy', () => {
  it('permette solo transizioni lineari conformi a Sez. 6 e blocca stati terminali', () => {
    expect(canTransitionWorkflow('da_prendere_in_carico', 'in_traduzione')).toBe(true);
    expect(canTransitionWorkflow('in_traduzione', 'in_revisione')).toBe(true);
    expect(canTransitionWorkflow('in_revisione', 'consegnato')).toBe(true);
    expect(canTransitionWorkflow('da_prendere_in_carico', 'annullato')).toBe(true);
    expect(canTransitionWorkflow('in_traduzione', 'annullato')).toBe(true);
    expect(canTransitionWorkflow('in_revisione', 'annullato')).toBe(true);

    // Transizioni illegali / retrograde / terminali
    expect(canTransitionWorkflow('in_revisione', 'in_traduzione')).toBe(false);
    expect(canTransitionWorkflow('da_prendere_in_carico', 'consegnato')).toBe(false);
    expect(canTransitionWorkflow('da_prendere_in_carico', 'in_revisione')).toBe(false);
    expect(canTransitionWorkflow('consegnato', 'in_traduzione')).toBe(false);
    expect(canTransitionWorkflow('consegnato', 'consegnato')).toBe(false);
    expect(canTransitionWorkflow('annullato', 'in_traduzione')).toBe(false);
    expect(isTerminalWorkflowState('consegnato')).toBe(true);
    expect(isTerminalWorkflowState('annullato')).toBe(true);
    expect(isTerminalWorkflowState('in_traduzione')).toBe(false);

    expect(canClientEditNotes('da_prendere_in_carico')).toBe(true);
    expect(canClientEditNotes('in_traduzione')).toBe(false);
  });

  it('verifica la finestra di annullo/riprogrammazione prenotazioni', () => {
    const now = new Date('2026-12-30T10:00:00Z');
    expect(isWithinBookingChangeWindow(new Date('2026-12-31T15:00:00Z'), now, 24)).toBe(true);
    expect(isWithinBookingChangeWindow(new Date('2026-12-30T20:00:00Z'), now, 24)).toBe(false);
    expect(getBookingCancelLimitHours()).toBeGreaterThanOrEqual(0);
  });
});

describe('AES-256-GCM (Buffer & Streaming) & SHA-256 Crypto', () => {
  it('cifra con IV casuale, decifra e rileva manomissioni ciphertext/AuthTag/SHA-256', async () => {
    const plaintext = Buffer.from('Contratto riservato LinguaDesk 2026', 'utf8');
    const hash = computeSha256(plaintext);
    const blob1 = encryptBufferAes256Gcm(plaintext, TEST_KEY);
    const blob2 = encryptBufferAes256Gcm(plaintext, TEST_KEY);

    expect(blob1.equals(blob2)).toBe(false); // IV 96-bit casuale
    expect(blob1.includes(plaintext)).toBe(false);
    expect(verifyAndDecrypt(blob1, hash, TEST_KEY).toString('utf8')).toBe(plaintext.toString('utf8'));

    // Manomissione di 1 byte sul ciphertext -> GCM AuthTag fail
    const tampered = Buffer.from(blob1);
    tampered[tampered.length - 1] ^= 0xff;
    expect(() => decryptBufferAes256Gcm(tampered, TEST_KEY)).toThrow();

    expect(() => decryptBufferAes256Gcm(Buffer.from('short'), TEST_KEY)).toThrow();
    expect(() => verifyAndDecrypt(blob1, '0'.repeat(64), TEST_KEY)).toThrow();
    expect(() => getMasterKey('invalid')).toThrow();

    // Roundtrip streaming
    const streamEnc = await encryptStreamAes256Gcm(Readable.from([plaintext]), TEST_KEY);
    expect(streamEnc.hashSha256).toBe(hash);
    expect(streamEnc.originalSize).toBe(plaintext.length);
    const streamDec = await decryptStreamAes256Gcm(
      Readable.from([streamEnc.encryptedBlob]),
      hash,
      TEST_KEY
    );
    expect(streamDec.toString('utf8')).toBe(plaintext.toString('utf8'));
    const streamDecNoHash = await decryptStreamAes256Gcm(
      Readable.from([streamEnc.encryptedBlob]),
      undefined,
      TEST_KEY
    );
    expect(streamDecNoHash.toString('utf8')).toBe(plaintext.toString('utf8'));
  });
});

describe('Zod Validators, HMAC Webhook, Rate Limit & RLS ScopedPrisma', () => {
  it('valida schemi critici di dominio (BCP-47, CF/P.IVA, azienda, servizi, NDA, analytics)', () => {
    expect(bcp47Schema.safeParse('it-IT').success).toBe(true);
    expect(bcp47Schema.safeParse('123!').success).toBe(false);
    expect(cfPartitaIvaSchema.safeParse('RSSMRA80A01A662U').success).toBe(true);
    expect(cfPartitaIvaSchema.safeParse('123').success).toBe(false);

    expect(
      registerSchema.safeParse({
        email: 'a@test.it',
        password: 'Password123!',
        nome: 'Mario',
        cognome: 'Rossi',
        tipologia_cliente: 'azienda',
        cf_partita_iva: '12345678901',
        indirizzo_fiscale: 'Via Roma 1',
        cap: '70121',
        citta: 'Bari',
        nazione: 'Italia',
      }).success
    ).toBe(false);

    expect(
      serviceSchema.safeParse({
        nome_servizio: 'Servizio errato',
        categoria: 'sincrono',
        unita_tariffaria: 'parola',
        tariffa_base: 10,
      }).success
    ).toBe(false);

    expect(
      serviceSchema.safeParse({
        nome_servizio: 'Traduzione',
        categoria: 'asincrono',
        unita_tariffaria: 'ora',
        tariffa_base: 50,
      }).success
    ).toBe(false);

    expect(
      serviceSchema.safeParse({
        nome_servizio: 'Traduzione tecnica',
        categoria: 'asincrono',
        unita_tariffaria: 'parola',
        tariffa_base: 0.12,
      }).success
    ).toBe(true);

    expect(
      translationCreateSchema.safeParse({
        id_servizio: 5,
        titolo: 'Manuale',
        lingua_sorgente: 'en-GB',
        quantita_metrica: 500,
        scadenza_consegna: '2027-01-10T10:00:00Z',
      }).success
    ).toBe(false);

    expect(
      bookingCreateSchema.safeParse({
        id_disponibilita: 1,
        id_servizio: 1,
        titolo: 'Call',
        lingua_sorgente: 'it-IT',
      }).success
    ).toBe(true);

    expect(
      clienteProfileUpdateSchema.safeParse({
        tipologia_cliente: 'azienda',
        ragione_sociale: '',
      }).success
    ).toBe(false);

    expect(
      adminProfileUpdateSchema.safeParse({
        lingue_lavoro: 'it-IT,en-GB',
        partita_iva: '01234567890',
      }).success
    ).toBe(true);

    expect(ndaSignSchema.safeParse({ accettato: false, firmatario_nome: 'Mario' }).success).toBe(false);
    expect(analyticsQuerySchema.safeParse({ from: '2026-01-01', to: '2026-12-31' }).success).toBe(true);
    expect(analyticsQuerySchema.safeParse({ from: 'invalid' }).success).toBe(false);
    expect(analyticsQuerySchema.safeParse({ from: '2026-02-31' }).success).toBe(false);
    expect(analyticsQuerySchema.safeParse({ to: '2026-99-99' }).success).toBe(false);

    const sampleIso = '2026-12-31T10:30:00.000Z';
    const localInput = toLocalDateTimeInput(sampleIso);
    expect(localInput).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    expect(localDateTimeToIso(localInput)).toBe(sampleIso);
    expect(toLocalDateTimeInput('not-a-date')).toBe('');
  });

  it('firma e verifica webhook HMAC (hex, sha256= e formato Stripe t=...,v1=...)', () => {
    expect(getWebhookSecret().length).toBeGreaterThanOrEqual(8);
    const payload = JSON.stringify({ id_gateway_esterno: 'gw_1', event_type: 'payment.succeeded' });
    const sig = signWebhookPayload(payload, 'secret123');
    expect(verifyWebhookSignature(payload, sig, 'secret123')).toBe(true);
    expect(verifyWebhookSignature(payload, `sha256=${sig}`, 'secret123')).toBe(true);

    const ts = '1700000000';
    const stripeV1 = signWebhookPayload(`${ts}.${payload}`, 'secret123');
    expect(verifyWebhookSignature(payload, `t=${ts},v1=${stripeV1}`, 'secret123')).toBe(true);
    expect(verifyWebhookSignature(payload, `v1=${stripeV1}`, 'secret123')).toBe(false);
    expect(verifyWebhookSignature(payload, 'tampered', 'secret123')).toBe(false);
    expect(verifyWebhookSignature(payload, null, 'secret123')).toBe(false);

    const session = createLocalCheckoutSession(42);
    expect(session.checkoutUrl).toBe('/cliente/pagamenti/checkout/42');
    expect(session.gatewaySessionId).toContain('gw_local_tx_42_');
  });

  it('applica rate limiting (429) e scoping RLS scopedPrisma', () => {
    resetRateLimitStore();
    expect(checkRateLimit('unit-bypass', 1, 60_000).allowed).toBe(true);
    expect(checkRateLimit('unit-ip', 2, 60_000, { forceEnforce: true }).allowed).toBe(true);
    expect(checkRateLimit('unit-ip', 2, 60_000, { forceEnforce: true }).allowed).toBe(true);
    const third = checkRateLimit('unit-ip', 2, 60_000, { forceEnforce: true });
    expect(third.allowed).toBe(false);
    expect(third.retryAfterSeconds).toBeGreaterThanOrEqual(1);
    resetRateLimitStore();

    const clientDb = scopedPrisma({
      userId: 77,
      role: 'cliente',
      email: 'c@test.it',
      nome: 'C',
      cognome: 'C',
    });
    expect(JSON.stringify(clientDb.incaricoWhere())).toContain('"id_cliente":77');
    expect(JSON.stringify(clientDb.notificaWhere())).toContain('"id_utente":77');
    expect(JSON.stringify(clientDb.fatturaWhere())).toContain('"id_cliente":77');
    expect(JSON.stringify(clientDb.ndaWhere())).toContain('"id_cliente":77');
    expect(JSON.stringify(clientDb.documentoWhere())).toContain('"id_cliente":77');
    expect(JSON.stringify(clientDb.preventivoWhere())).toContain('"id_cliente":77');
    expect(JSON.stringify(clientDb.transazioneWhere())).toContain('"id_cliente":77');
    expect(JSON.stringify(clientDb.prenotazioneWhere())).toContain('"id_cliente":77');
    expect(JSON.stringify(clientDb.traduzioneWhere())).toContain('"id_cliente":77');
    expect(JSON.stringify(clientDb.utenteWhere())).toContain('"id_utente":77');
    expect(JSON.stringify(clientDb.clienteWhere())).toContain('"id_utente":77');

    const adminDb = scopedPrisma({
      userId: 1,
      role: 'mediatrice',
      email: 'a@test.it',
      nome: 'A',
      cognome: 'A',
    });
    expect(adminDb.utenteWhere()).toEqual({});
    expect(adminDb.clienteWhere()).toEqual({});
    expect(adminDb.incaricoWhere()).toEqual({});
    expect(adminDb.prenotazioneWhere()).toEqual({});
    expect(adminDb.traduzioneWhere()).toEqual({});
    expect(adminDb.documentoWhere()).toEqual({});
    expect(adminDb.ndaWhere()).toEqual({});
    expect(adminDb.preventivoWhere()).toEqual({});
    expect(adminDb.transazioneWhere()).toEqual({});
    expect(adminDb.fatturaWhere()).toEqual({});
    expect(adminDb.notificaWhere()).toEqual({});
  });
});
