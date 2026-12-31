import crypto from 'crypto';
import http from 'http';
import request from 'supertest';
import { NextRequest } from 'next/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { GetObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { prisma } from '@/lib/prisma';
import { seedDatabase } from '../../prisma/seed';
import { signPasswordResetToken, signSessionToken, SESSION_COOKIE_NAME } from '@/lib/auth/jwt';
import { signWebhookPayload } from '@/lib/integrations/payment';
import { getS3Client } from '@/lib/crypto/storage';
import { middleware } from '@/middleware';

import { GET as publicProfileGet } from '@/app/api/public/profile/route';
import { GET as publicServicesGet } from '@/app/api/public/services/route';
import { GET as publicServiceByIdGet } from '@/app/api/public/services/[id]/route';
import { GET as publicAvailabilityGet } from '@/app/api/public/availability/route';
import { POST as registerPost } from '@/app/api/auth/register/route';
import { POST as bookingsPost } from '@/app/api/bookings/route';
import { PATCH as bookingPatch } from '@/app/api/bookings/[id]/route';
import { POST as expireHoldsPost } from '@/app/api/bookings/expire-holds/route';
import { POST as checkoutPost } from '@/app/api/payments/checkout/route';
import { POST as simulatePost } from '@/app/api/payments/simulate/route';
import { POST as webhookPost } from '@/app/api/webhooks/payment/route';
import { PATCH as paymentPatch, DELETE as paymentDelete } from '@/app/api/payments/[id]/route';
import { POST as translationsPost } from '@/app/api/translations/route';
import { PATCH as translationPatch } from '@/app/api/translations/[id]/route';
import { POST as deadlinesJobPost } from '@/app/api/admin/jobs/deadlines/route';
import { POST as documentsPost } from '@/app/api/documents/route';
import { GET as documentDownloadGet } from '@/app/api/documents/[id]/download/route';
import { DELETE as documentDelete } from '@/app/api/documents/[id]/route';
import { POST as ndaPost } from '@/app/api/nda/route';
import { POST as ndaSignPost } from '@/app/api/nda/[id]/sign/route';
import { POST as ndaCountersignPost } from '@/app/api/nda/[id]/countersign/route';
import { GET as ndaDownloadGet } from '@/app/api/nda/[id]/download/route';
import { PATCH as ndaPatch, DELETE as ndaDelete } from '@/app/api/nda/[id]/route';
import { POST as quotesPost } from '@/app/api/quotes/route';
import { PATCH as quotePatch, DELETE as quoteDelete } from '@/app/api/quotes/[id]/route';
import { GET as quoteDownloadGet } from '@/app/api/quotes/[id]/download/route';
import { GET as invoicesGet } from '@/app/api/invoices/route';
import { PATCH as invoicePatch, DELETE as invoiceDelete } from '@/app/api/invoices/[id]/route';
import { GET as invoiceDownloadGet } from '@/app/api/invoices/[id]/download/route';
import { GET as notificationsGet } from '@/app/api/notifications/route';
import { GET as incaricoGet, DELETE as incaricoDelete } from '@/app/api/incarichi/[id]/route';
import { POST as resetPasswordPost, PATCH as resetPasswordPatch } from '@/app/api/auth/reset-password/route';
import { DELETE as adminProfileDelete } from '@/app/api/admin/profile/route';
import { PATCH as adminClientPatch, DELETE as adminClientDelete } from '@/app/api/admin/clients/[id]/route';
import { DELETE as adminSlotDelete } from '@/app/api/admin/availability/[id]/route';
import { GET as analyticsGet } from '@/app/api/analytics/route';

async function authCookie(userId: number, role: 'cliente' | 'mediatrice', email: string) {
  const token = await signSessionToken({
    userId,
    role,
    email,
    nome: 'Test',
    cognome: 'User',
  });
  return `${SESSION_COOKIE_NAME}=${token}`;
}

function makeJsonReq(
  url: string,
  method: string,
  body?: unknown,
  cookie?: string,
  headers?: Record<string, string>
) {
  return new Request(url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { cookie } : {}),
      ...(headers ?? {}),
    },
    ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
  });
}

describe('Integration Suite Completa TC-01 – TC-15 (MySQL + MinIO + Supertest + Middleware)', () => {
  let adminId = 0;
  let clientAId = 0;
  let clientBId = 0;
  let clientCId = 0;
  let syncServiceId = 0;
  let asyncServiceId = 0;

  beforeAll(async () => {
    await prisma.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 0');
    for (const tbl of [
      'NOTIFICA',
      'FATTURA',
      'TRANSAZIONE_PAGAMENTO',
      'PREVENTIVO',
      'ACCORDO_NDA',
      'DOCUMENTO',
      'TRADUZIONE_ASINCRONA',
      'PRENOTAZIONE_SINCRONA',
      'INCARICO',
      'DISPONIBILITA',
      'SERVIZIO',
      'CLIENTE',
      'MEDIATRICE',
      'UTENTE',
    ]) {
      await prisma.$executeRawUnsafe(`TRUNCATE TABLE \`${tbl}\``);
    }
    await prisma.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 1');

    await seedDatabase(prisma);
    await seedDatabase(prisma); // Verifica idempotenza del seed

    const admin = await prisma.utente.findUniqueOrThrow({
      where: { email: 'elena.rossi@linguadesk.it' },
    });
    adminId = admin.id_utente;

    const syncSvc = await prisma.servizio.findFirstOrThrow({ where: { categoria: 'sincrono' } });
    const asyncSvc = await prisma.servizio.findFirstOrThrow({ where: { categoria: 'asincrono' } });
    syncServiceId = syncSvc.id_servizio;
    asyncServiceId = asyncSvc.id_servizio;
  });

  it('Seed t=0: esattamente 30 record iniziali (1+1+8+20) e guardie middleware RBAC', async () => {
    const [u, m, s, d] = await Promise.all([
      prisma.utente.count(),
      prisma.mediatrice.count(),
      prisma.servizio.count(),
      prisma.disponibilita.count(),
    ]);
    expect([u, m, s, d]).toEqual([1, 1, 8, 20]);

    // Anonimo -> redirect /auth/login?next=/cliente/dashboard?servizio=1 (preserva query string)
    const anonRes = await middleware(new NextRequest('http://localhost/cliente/dashboard?servizio=1'));
    expect(anonRes.status).toBe(307);
    expect(anonRes.headers.get('location')).toContain(
      '/auth/login?next=%2Fcliente%2Fdashboard%3Fservizio%3D1'
    );

    // Admin su /cliente/booking -> redirect /admin/dashboard
    const adminToken = await signSessionToken({
      userId: adminId,
      role: 'mediatrice',
      email: 'elena.rossi@linguadesk.it',
      nome: 'Elena',
      cognome: 'Rossi',
    });
    const adminOnClient = await middleware(
      new NextRequest('http://localhost/cliente/booking', {
        headers: { cookie: `${SESSION_COOKIE_NAME}=${adminToken}` },
      })
    );
    expect(adminOnClient.status).toBe(307);
    expect(adminOnClient.headers.get('location')).toContain('/admin/dashboard');
  });

  it('TC-02: registrazione azienda senza ragione_sociale (400), UQ email e CF separati (409), creazione atomica + notifica benvenuto', async () => {
    const badRes = await registerPost(
      makeJsonReq('http://localhost/api/auth/register', 'POST', {
        email: 'bad@azienda.it',
        password: 'Password123!',
        nome: 'Luca',
        cognome: 'Bianchi',
        tipologia_cliente: 'azienda',
        cf_partita_iva: '11111111111',
        indirizzo_fiscale: 'Via Napoli 10',
        cap: '70121',
        citta: 'Bari',
        nazione: 'Italia',
      })
    );
    expect(badRes.status).toBe(400);

    const resA = await registerPost(
      makeJsonReq('http://localhost/api/auth/register', 'POST', {
        email: 'clientea@test.it',
        password: 'Password123!',
        nome: 'Marco',
        cognome: 'Verdi',
        tipologia_cliente: 'azienda',
        ragione_sociale: 'Verdi Export Srl',
        cf_partita_iva: 'IT09876543210',
        indirizzo_fiscale: 'Via Sparano 5',
        cap: '70121',
        citta: 'Bari',
        provincia: 'BA',
        nazione: 'Italia',
        codice_sdi_pec: 'SUBM70N',
      })
    );
    expect(resA.status).toBe(201);
    clientAId = (await resA.json()).user.id_utente;

    // Verifica creazione atomica UTENTE (bcrypt 60 char) + CLIENTE + notifica benvenuto
    const uA = await prisma.utente.findUniqueOrThrow({ where: { id_utente: clientAId } });
    expect(uA.password_hash).toHaveLength(60);
    const welcomeNotif = await prisma.notifica.findFirst({
      where: { id_utente: clientAId, tipo_evento: 'REGISTRAZIONE_BENVENUTO' },
    });
    expect(welcomeNotif?.stato_invio).toBe('inviata');

    // Conflitto solo email duplicata (CF nuovo) -> 409
    const dupEmail = await registerPost(
      makeJsonReq('http://localhost/api/auth/register', 'POST', {
        email: 'clientea@test.it',
        password: 'Password123!',
        nome: 'Dup',
        cognome: 'Email',
        tipologia_cliente: 'privato',
        cf_partita_iva: 'IT99999999999',
        indirizzo_fiscale: 'Via Roma 2',
        cap: '20121',
        citta: 'Milano',
        nazione: 'Italia',
      })
    );
    expect(dupEmail.status).toBe(409);

    // Conflitto solo CF/P.IVA duplicato (email nuova) -> 409
    const dupCf = await registerPost(
      makeJsonReq('http://localhost/api/auth/register', 'POST', {
        email: 'nuovaemail@test.it',
        password: 'Password123!',
        nome: 'Dup',
        cognome: 'CF',
        tipologia_cliente: 'privato',
        cf_partita_iva: 'IT09876543210',
        indirizzo_fiscale: 'Via Roma 2',
        cap: '20121',
        citta: 'Milano',
        nazione: 'Italia',
      })
    );
    expect(dupCf.status).toBe(409);

    // Cliente B (DE) e Cliente C (FR) per TC-13 e TC-15
    const resB = await registerPost(
      makeJsonReq('http://localhost/api/auth/register', 'POST', {
        email: 'clienteb@test.de',
        password: 'Password123!',
        nome: 'Hans',
        cognome: 'Muller',
        tipologia_cliente: 'privato',
        cf_partita_iva: 'DE123456789',
        indirizzo_fiscale: 'Alexanderplatz 1',
        cap: '10178',
        citta: 'Berlin',
        nazione: 'Germania',
      })
    );
    expect(resB.status).toBe(201);
    clientBId = (await resB.json()).user.id_utente;

    const resC = await registerPost(
      makeJsonReq('http://localhost/api/auth/register', 'POST', {
        email: 'clientec@test.fr',
        password: 'Password123!',
        nome: 'Claire',
        cognome: 'Dupont',
        tipologia_cliente: 'azienda',
        ragione_sociale: 'Dupont SAS',
        cf_partita_iva: 'FR987654321',
        indirizzo_fiscale: 'Rue de Rivoli 10',
        cap: '75001',
        citta: 'Paris',
        nazione: 'Francia',
      })
    );
    expect(resC.status).toBe(201);
    clientCId = (await resC.json()).user.id_utente;
  });

  it('TC-01: vetrina pubblica via Supertest espone solo servizi attivi e slot liberi, zero dati clienti', async () => {
    const hiddenSvc = await prisma.servizio.create({
      data: {
        nome_servizio: 'Servizio Disattivo',
        categoria: 'sincrono',
        unita_tariffaria: 'ora',
        tariffa_base: 99,
        attivo: false,
        id_mediatrice: adminId,
      },
    });
    await prisma.disponibilita.createMany({
      data: [
        {
          data_inizio: new Date(Date.now() + 86400000 * 40),
          data_fine: new Date(Date.now() + 86400000 * 40 + 3600000),
          stato_slot: 'bloccato',
          id_mediatrice: adminId,
        },
        {
          data_inizio: new Date(Date.now() + 86400000 * 41),
          data_fine: new Date(Date.now() + 86400000 * 41 + 3600000),
          stato_slot: 'prenotato',
          id_mediatrice: adminId,
        },
      ],
    });

    // Verifica HTTP con Supertest su server bridge
    const server = http.createServer(async (req, res) => {
      const fullUrl = `http://localhost${req.url}`;
      const nextRes = req.url?.startsWith('/api/public/profile')
        ? await publicProfileGet()
        : req.url?.startsWith('/api/public/availability')
          ? await publicAvailabilityGet(new Request(fullUrl))
          : await publicServicesGet(new Request(fullUrl));
      res.statusCode = nextRes.status;
      res.setHeader('Content-Type', 'application/json');
      res.end(await nextRes.text());
    });

    const profRes = await request(server).get('/api/public/profile').expect(200);
    expect(JSON.stringify(profRes.body)).not.toContain('clientea@test.it');
    expect(profRes.body.profile.partita_iva).toBeUndefined();
    expect(profRes.body.profile.utente.password_hash).toBeUndefined();

    const svcRes = await request(server).get('/api/public/services').expect(200);
    expect(svcRes.body.services.every((s: { attivo: boolean; id_mediatrice?: number }) => s.attivo && s.id_mediatrice === undefined)).toBe(true);
    expect(svcRes.body.services.some((s: { nome_servizio: string }) => s.nome_servizio === 'Servizio Disattivo')).toBe(false);

    const avRes = await request(server).get('/api/public/availability').expect(200);
    expect(avRes.body.slots.every((s: { stato_slot: string }) => s.stato_slot === 'libero')).toBe(true);

    // Dettaglio servizio disattivo -> 404
    const hiddenDetail = await publicServiceByIdGet(
      new Request(`http://localhost/api/public/services/${hiddenSvc.id_servizio}`),
      { params: Promise.resolve({ id: String(hiddenSvc.id_servizio) }) }
    );
    expect(hiddenDetail.status).toBe(404);
  });

  it('TC-03: concorrenza booking con lock FOR UPDATE consente 1 sola prenotazione e verifica le 4 entità DB', async () => {
    const freeSlot = await prisma.disponibilita.findFirstOrThrow({
      where: { stato_slot: 'libero' },
      orderBy: { data_inizio: 'asc' },
    });

    const cookieA = await authCookie(clientAId, 'cliente', 'clientea@test.it');
    const cookieB = await authCookie(clientBId, 'cliente', 'clienteb@test.de');

    const [r1, r2] = await Promise.all([
      bookingsPost(
        makeJsonReq(
          'http://localhost/api/bookings',
          'POST',
          {
            id_disponibilita: freeSlot.id_disponibilita,
            id_servizio: syncServiceId,
            titolo: 'Call Concorrente A',
            lingua_sorgente: 'it-IT',
            lingua_destinazione: 'en-GB',
            provider_video: 'google_meet',
          },
          cookieA
        )
      ),
      bookingsPost(
        makeJsonReq(
          'http://localhost/api/bookings',
          'POST',
          {
            id_disponibilita: freeSlot.id_disponibilita,
            id_servizio: syncServiceId,
            titolo: 'Call Concorrente B',
            lingua_sorgente: 'de-DE',
            lingua_destinazione: 'it-IT',
            provider_video: 'zoom',
          },
          cookieB
        )
      ),
    ]);

    expect([r1.status, r2.status].sort()).toEqual([201, 409]);

    const slotDb = await prisma.disponibilita.findUniqueOrThrow({
      where: { id_disponibilita: freeSlot.id_disponibilita },
    });
    expect(slotDb.stato_slot).toBe('prenotato');

    const prenotazioniSlot = await prisma.prenotazioneSincrona.findMany({
      where: { id_disponibilita: freeSlot.id_disponibilita },
      include: { incarico: { include: { preventivi: true } } },
    });
    expect(prenotazioniSlot).toHaveLength(1);
    expect(prenotazioniSlot[0].stato_prenotazione).toBe('in_attesa');
    expect(prenotazioniSlot[0].durata_minuti).toBeGreaterThanOrEqual(15);
    expect(prenotazioniSlot[0].incarico.attivo).toBe(true);
    expect(prenotazioniSlot[0].incarico.preventivi).toHaveLength(1);
  });

  it('TC-04: webhook HMAC pagamento completato genera meeting video, fattura PDF cifrata e notifica', async () => {
    const cookieA = await authCookie(clientAId, 'cliente', 'clientea@test.it');
    const freeSlot = await prisma.disponibilita.findFirstOrThrow({
      where: { stato_slot: 'libero' },
      orderBy: { data_inizio: 'desc' },
    });

    const bkRes = await bookingsPost(
      makeJsonReq(
        'http://localhost/api/bookings',
        'POST',
        {
          id_disponibilita: freeSlot.id_disponibilita,
          id_servizio: syncServiceId,
          titolo: 'Consulenza Pagamento HMAC',
          lingua_sorgente: 'it-IT',
          lingua_destinazione: 'en-GB',
          provider_video: 'google_meet',
        },
        cookieA
      )
    );
    expect(bkRes.status).toBe(201);
    const bkJson = await bkRes.json();
    const quoteId = bkJson.preventivo.id_preventivo;
    const incaricoId = bkJson.incarico.id_incarico;

    const chk = await checkoutPost(
      makeJsonReq('http://localhost/api/payments/checkout', 'POST', { id_preventivo: quoteId }, cookieA)
    );
    expect(chk.status).toBe(201);
    const txOk = (await chk.json()).transazione;

    const okBody = JSON.stringify({
      id_gateway_esterno: txOk.id_gateway_esterno,
      id_transazione: txOk.id_transazione,
      event_type: 'payment.succeeded',
    });
    const wh = await webhookPost(
      makeJsonReq('http://localhost/api/webhooks/payment', 'POST', okBody, undefined, {
        'x-linguadesk-signature': signWebhookPayload(okBody),
      })
    );
    expect(wh.status).toBe(200);
    const whJson = await wh.json();

    // Verifica stato su DB delle 5 entità coinvolte
    const txDb = await prisma.transazionePagamento.findUniqueOrThrow({ where: { id_transazione: txOk.id_transazione } });
    expect(txDb.stato_transazione).toBe('completata');
    expect(txDb.codice_ricevuta).toBeTruthy();

    const prevDb = await prisma.preventivo.findUniqueOrThrow({ where: { id_preventivo: quoteId } });
    expect(prevDb.stato_approvazione).toBe('approvato');

    const prenDb = await prisma.prenotazioneSincrona.findUniqueOrThrow({ where: { id_incarico: incaricoId } });
    expect(prenDb.stato_prenotazione).toBe('confermata');
    expect(prenDb.url_meeting).toContain('meet.local.linguadesk');
    expect(prenDb.id_meeting_esterno).toBeTruthy();

    // Verifica PDF fattura cifrato su MinIO (non %PDF in chiaro) e decifrabile come %PDF-
    const rawInv = await getS3Client().send(
      new GetObjectCommand({
        Bucket: process.env.S3_BUCKET || 'linguadesk-private',
        Key: whJson.fattura.percorso_pdf_fattura,
      })
    );
    const rawInvBytes = Buffer.from(await rawInv.Body!.transformToByteArray());
    expect(rawInvBytes.subarray(0, 4).toString('ascii')).not.toBe('%PDF');

    const dlInv = await invoiceDownloadGet(
      new Request(`http://localhost/api/invoices/${whJson.fattura.id_fattura}/download`, {
        headers: { cookie: cookieA },
      }),
      { params: Promise.resolve({ id: String(whJson.fattura.id_fattura) }) }
    );
    expect(dlInv.status).toBe(200);
    const pdfBytes = Buffer.from(await dlInv.arrayBuffer());
    expect(pdfBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-');

    const notifDb = await prisma.notifica.findFirst({
      where: { id_incarico: incaricoId, tipo_evento: 'PAGAMENTO_CONFERMATO' },
    });
    expect(notifDb?.stato_invio).toBe('inviata');
  });

  it('TC-05: idempotenza webhook duplicato, fallimento + retry in hold, e rilascio slot a scadenza hold', async () => {
    const cookieA = await authCookie(clientAId, 'cliente', 'clientea@test.it');
    const cookieAdmin = await authCookie(adminId, 'mediatrice', 'elena.rossi@linguadesk.it');

    // Parte A: fallimento + retry + idempotenza duplicato
    const slot1 = await prisma.disponibilita.findFirstOrThrow({ where: { stato_slot: 'libero' } });
    const bk1 = await (
      await bookingsPost(
        makeJsonReq(
          'http://localhost/api/bookings',
          'POST',
          { id_disponibilita: slot1.id_disponibilita, id_servizio: syncServiceId, titolo: 'Booking Retry', lingua_sorgente: 'it-IT' },
          cookieA
        )
      )
    ).json();

    const txFail = (
      await (
        await checkoutPost(
          makeJsonReq('http://localhost/api/payments/checkout', 'POST', { id_preventivo: bk1.preventivo.id_preventivo }, cookieA)
        )
      ).json()
    ).transazione;

    const failBody = JSON.stringify({
      id_gateway_esterno: txFail.id_gateway_esterno,
      id_transazione: txFail.id_transazione,
      event_type: 'payment.failed',
    });
    // Firma errata -> 401
    expect(
      (
        await webhookPost(
          makeJsonReq('http://localhost/api/webhooks/payment', 'POST', failBody, undefined, {
            'x-linguadesk-signature': 'invalid_sig',
          })
        )
      ).status
    ).toBe(401);

    await webhookPost(
      makeJsonReq('http://localhost/api/webhooks/payment', 'POST', failBody, undefined, {
        'x-linguadesk-signature': signWebhookPayload(failBody),
      })
    );
    expect((await prisma.transazionePagamento.findUniqueOrThrow({ where: { id_transazione: txFail.id_transazione } })).stato_transazione).toBe('fallita');
    expect((await prisma.disponibilita.findUniqueOrThrow({ where: { id_disponibilita: slot1.id_disponibilita } })).stato_slot).toBe('prenotato');

    // Secondo tentativo sullo stesso preventivo -> successo + re-invio duplicato idempotente
    const txOk = (
      await (
        await checkoutPost(
          makeJsonReq('http://localhost/api/payments/checkout', 'POST', { id_preventivo: bk1.preventivo.id_preventivo }, cookieA)
        )
      ).json()
    ).transazione;
    const okBody = JSON.stringify({
      id_gateway_esterno: txOk.id_gateway_esterno,
      id_transazione: txOk.id_transazione,
      event_type: 'payment.succeeded',
    });
    const okSig = signWebhookPayload(okBody);
    await webhookPost(makeJsonReq('http://localhost/api/webhooks/payment', 'POST', okBody, undefined, { 'x-linguadesk-signature': okSig }));
    const dupRes = await webhookPost(makeJsonReq('http://localhost/api/webhooks/payment', 'POST', okBody, undefined, { 'x-linguadesk-signature': okSig }));
    expect((await dupRes.json()).idempotent).toBe(true);
    expect(await prisma.fattura.count({ where: { id_transazione: txOk.id_transazione } })).toBe(1);
    expect(await prisma.notifica.count({ where: { id_incarico: bk1.incarico.id_incarico, tipo_evento: 'PAGAMENTO_CONFERMATO' } })).toBe(1);

    // Parte B: rilascio slot su fallimento definitivo (release_hold: true) + scadenza hold (expire-holds)
    const slot2 = await prisma.disponibilita.findFirstOrThrow({ where: { stato_slot: 'libero' } });
    const bk2 = await (
      await bookingsPost(
        makeJsonReq(
          'http://localhost/api/bookings',
          'POST',
          { id_disponibilita: slot2.id_disponibilita, id_servizio: syncServiceId, titolo: 'Booking Release Hold', lingua_sorgente: 'it-IT' },
          cookieA
        )
      )
    ).json();
    const tx2 = (
      await (
        await checkoutPost(
          makeJsonReq('http://localhost/api/payments/checkout', 'POST', { id_preventivo: bk2.preventivo.id_preventivo }, cookieA)
        )
      ).json()
    ).transazione;
    const relBody = JSON.stringify({
      id_gateway_esterno: tx2.id_gateway_esterno,
      id_transazione: tx2.id_transazione,
      event_type: 'payment.failed',
      release_hold: true,
    });
    await webhookPost(makeJsonReq('http://localhost/api/webhooks/payment', 'POST', relBody, undefined, { 'x-linguadesk-signature': signWebhookPayload(relBody) }));
    expect((await prisma.disponibilita.findUniqueOrThrow({ where: { id_disponibilita: slot2.id_disponibilita } })).stato_slot).toBe('libero');
    expect((await prisma.incarico.findUniqueOrThrow({ where: { id_incarico: bk2.incarico.id_incarico } })).attivo).toBe(false);

    // Scadenza hold via POST /api/bookings/expire-holds
    const slot3 = await prisma.disponibilita.findFirstOrThrow({ where: { stato_slot: 'libero' } });
    const bk3 = await (
      await bookingsPost(
        makeJsonReq(
          'http://localhost/api/bookings',
          'POST',
          { id_disponibilita: slot3.id_disponibilita, id_servizio: syncServiceId, titolo: 'Booking Expired Hold', lingua_sorgente: 'it-IT' },
          cookieA
        )
      )
    ).json();
    await prisma.incarico.update({
      where: { id_incarico: bk3.incarico.id_incarico },
      data: { data_creazione: new Date(Date.now() - 120 * 60_000) },
    });
    const expRes = await expireHoldsPost(makeJsonReq('http://localhost/api/bookings/expire-holds', 'POST', undefined, cookieAdmin));
    expect((await expRes.json()).expiredCount).toBeGreaterThanOrEqual(1);
    expect((await prisma.disponibilita.findUniqueOrThrow({ where: { id_disponibilita: slot3.id_disponibilita } })).stato_slot).toBe('libero');
  });

  it('TC-06: annullo entro termini (DL + slot libero + rimborso + storno fattura), rifiuto oltre termini e blocco reschedule su annullata', async () => {
    const cookieA = await authCookie(clientAId, 'cliente', 'clientea@test.it');
    const pren = await prisma.prenotazioneSincrona.findFirstOrThrow({
      where: { stato_prenotazione: 'confermata', incarico: { id_cliente: clientAId } },
    });

    const cancelOk = await bookingPatch(
      makeJsonReq(`http://localhost/api/bookings/${pren.id_incarico}`, 'PATCH', { action: 'cancel' }, cookieA),
      { params: Promise.resolve({ id: String(pren.id_incarico) }) }
    );
    expect(cancelOk.status).toBe(200);

    expect((await prisma.incarico.findUniqueOrThrow({ where: { id_incarico: pren.id_incarico } })).attivo).toBe(false);
    expect((await prisma.prenotazioneSincrona.findUniqueOrThrow({ where: { id_incarico: pren.id_incarico } })).stato_prenotazione).toBe('annullata');
    expect((await prisma.disponibilita.findUniqueOrThrow({ where: { id_disponibilita: pren.id_disponibilita } })).stato_slot).toBe('libero');
    expect(
      await prisma.transazionePagamento.findFirst({
        where: { stato_transazione: 'rimborsata', preventivo: { id_incarico: pren.id_incarico } },
      })
    ).not.toBeNull();
    expect(
      await prisma.fattura.findFirst({
        where: { stato_fattura: 'stornata', transazione: { preventivo: { id_incarico: pren.id_incarico } } },
      })
    ).not.toBeNull();

    // Regressione CRIT-02: impossibile riprogrammare una prenotazione annullata -> 409
    const anyFree = await prisma.disponibilita.findFirstOrThrow({ where: { stato_slot: 'libero', id_disponibilita: { not: pren.id_disponibilita } } });
    const badResched = await bookingPatch(
      makeJsonReq(`http://localhost/api/bookings/${pren.id_incarico}`, 'PATCH', { action: 'reschedule', new_id_disponibilita: anyFree.id_disponibilita }, cookieA),
      { params: Promise.resolve({ id: String(pren.id_incarico) }) }
    );
    expect(badResched.status).toBe(409);

    // Annullo oltre termini (< 24h) -> 403 e stato immutato
    const soonSlot = await prisma.disponibilita.create({
      data: {
        data_inizio: new Date(Date.now() + 2 * 3600000),
        data_fine: new Date(Date.now() + 3 * 3600000),
        stato_slot: 'libero',
        id_mediatrice: adminId,
      },
    });
    const soonId = (
      await (
        await bookingsPost(
          makeJsonReq(
            'http://localhost/api/bookings',
            'POST',
            { id_disponibilita: soonSlot.id_disponibilita, id_servizio: syncServiceId, titolo: 'Sessione Imminente', lingua_sorgente: 'it-IT' },
            cookieA
          )
        )
      ).json()
    ).incarico.id_incarico;

    const cancelLate = await bookingPatch(
      makeJsonReq(`http://localhost/api/bookings/${soonId}`, 'PATCH', { action: 'cancel' }, cookieA),
      { params: Promise.resolve({ id: String(soonId) }) }
    );
    expect(cancelLate.status).toBe(403);
    expect((await prisma.disponibilita.findUniqueOrThrow({ where: { id_disponibilita: soonSlot.id_disponibilita } })).stato_slot).toBe('prenotato');
  });

  it('TC-07: traduzione asincrona impone lingua_destinazione NOT NULL e blocca note in in_traduzione (403)', async () => {
    const cookieA = await authCookie(clientAId, 'cliente', 'clientea@test.it');
    const cookieAdmin = await authCookie(adminId, 'mediatrice', 'elena.rossi@linguadesk.it');

    const badNoDest = await translationsPost(
      makeJsonReq(
        'http://localhost/api/translations',
        'POST',
        {
          id_servizio: asyncServiceId,
          titolo: 'Senza Dest',
          lingua_sorgente: 'de-DE',
          quantita_metrica: 500,
          scadenza_consegna: new Date(Date.now() + 7 * 86400000).toISOString(),
        },
        cookieA
      )
    );
    expect(badNoDest.status).toBe(400);

    const trRes = await translationsPost(
      makeJsonReq(
        'http://localhost/api/translations',
        'POST',
        {
          id_servizio: asyncServiceId,
          titolo: 'Manuale Tecnico Valvole',
          lingua_sorgente: 'de-DE',
          lingua_destinazione: 'it-IT',
          quantita_metrica: 1500,
          scadenza_consegna: new Date(Date.now() + 7 * 86400000).toISOString(),
        },
        cookieA
      )
    );
    expect(trRes.status).toBe(201);
    const trId = (await trRes.json()).incarico.id_incarico;

    // Modifica note in da_prendere_in_carico -> 200
    expect(
      (
        await translationPatch(
          makeJsonReq(`http://localhost/api/translations/${trId}`, 'PATCH', { note_richiesta: 'Usare glossario ISO' }, cookieA),
          { params: Promise.resolve({ id: String(trId) }) }
        )
      ).status
    ).toBe(200);
    expect((await prisma.incarico.findUniqueOrThrow({ where: { id_incarico: trId } })).note_richiesta).toBe('Usare glossario ISO');

    // Admin passa a in_traduzione -> Cliente NON può più modificare note (403 esattamente in in_traduzione!)
    await translationPatch(
      makeJsonReq(`http://localhost/api/translations/${trId}`, 'PATCH', { stato_workflow: 'in_traduzione' }, cookieAdmin),
      { params: Promise.resolve({ id: String(trId) }) }
    );
    const noteDenied = await translationPatch(
      makeJsonReq(`http://localhost/api/translations/${trId}`, 'PATCH', { note_richiesta: 'Troppo tardi' }, cookieA),
      { params: Promise.resolve({ id: String(trId) }) }
    );
    expect(noteDenied.status).toBe(403);
  });

  it('TC-08: avanzamento workflow completo con notifiche automatiche, blocco 422 su transizione illegale e job scadenze', async () => {
    const cookieAdmin = await authCookie(adminId, 'mediatrice', 'elena.rossi@linguadesk.it');
    const tr = await prisma.traduzioneAsincrona.findFirstOrThrow({
      where: { stato_workflow: 'in_traduzione' },
    });

    for (const stato of ['in_revisione', 'consegnato'] as const) {
      const adv = await translationPatch(
        makeJsonReq(`http://localhost/api/translations/${tr.id_incarico}`, 'PATCH', { stato_workflow: stato }, cookieAdmin),
        { params: Promise.resolve({ id: String(tr.id_incarico) }) }
      );
      expect(adv.status).toBe(200);
    }

    const wfNotifs = await prisma.notifica.count({
      where: { id_incarico: tr.id_incarico, tipo_evento: 'AGGIORNAMENTO_WORKFLOW' },
    });
    expect(wfNotifs).toBe(3); // in_traduzione + in_revisione + consegnato

    const illegal = await translationPatch(
      makeJsonReq(`http://localhost/api/translations/${tr.id_incarico}`, 'PATCH', { stato_workflow: 'in_traduzione' }, cookieAdmin),
      { params: Promise.resolve({ id: String(tr.id_incarico) }) }
    );
    expect(illegal.status).toBe(422);

    // Job scadenze con traduzione in scadenza entro 24h (e deduplicazione)
    const dueTr = await (
      await translationsPost(
        makeJsonReq(
          'http://localhost/api/translations',
          'POST',
          {
            id_cliente: clientAId,
            id_servizio: asyncServiceId,
            titolo: 'Traduzione Urgente',
            lingua_sorgente: 'fr-FR',
            lingua_destinazione: 'it-IT',
            quantita_metrica: 400,
            scadenza_consegna: new Date(Date.now() + 12 * 3600000).toISOString(),
          },
          cookieAdmin
        )
      )
    ).json();
    const job1 = await deadlinesJobPost(makeJsonReq('http://localhost/api/admin/jobs/deadlines', 'POST', undefined, cookieAdmin));
    expect((await job1.json()).notifiedCount).toBeGreaterThanOrEqual(1);
    const job2 = await deadlinesJobPost(makeJsonReq('http://localhost/api/admin/jobs/deadlines', 'POST', undefined, cookieAdmin));
    expect((await job2.json()).notifiedCount).toBe(0); // deduplicato
    expect(dueTr.incarico.id_incarico).toBeGreaterThan(0);
  });

  it('TC-09: documenti AES-256-GCM (sorgente, tradotto, bozza), MIME/magic bytes, verifica SHA-256 e DP solo bozza', async () => {
    const cookieA = await authCookie(clientAId, 'cliente', 'clientea@test.it');
    const cookieAdmin = await authCookie(adminId, 'mediatrice', 'elena.rossi@linguadesk.it');
    const inc = await prisma.incarico.findFirstOrThrow({ where: { id_cliente: clientAId, attivo: true } });

    // File spoofed (.pdf ma header eseguibile MZ) -> 400
    const fdSpoof = new FormData();
    fdSpoof.append('file', new File([Buffer.from('MZ_FAKE_EXE')], 'virus.pdf', { type: 'application/pdf' }));
    fdSpoof.append('id_incarico', String(inc.id_incarico));
    fdSpoof.append('tipo_ruolo', 'sorgente');
    expect(
      (await documentsPost(new Request('http://localhost/api/documents', { method: 'POST', headers: { cookie: cookieA }, body: fdSpoof }))).status
    ).toBe(400);

    // Upload sorgente Cliente
    const secretText = 'TESTO_CONFIDENZIALE_IN_CHIARO_NON_DEVE_APPARIRE_SU_MINIO';
    const fdSrc = new FormData();
    fdSrc.append('file', new File([secretText], 'contratto.txt', { type: 'text/plain' }));
    fdSrc.append('id_incarico', String(inc.id_incarico));
    fdSrc.append('tipo_ruolo', 'sorgente');
    const docSrc = (
      await (
        await documentsPost(new Request('http://localhost/api/documents', { method: 'POST', headers: { cookie: cookieA }, body: fdSrc }))
      ).json()
    ).documento;

    // Verifica oggetto grezzo cifrato su MinIO
    const rawObj = await getS3Client().send(
      new GetObjectCommand({ Bucket: process.env.S3_BUCKET || 'linguadesk-private', Key: docSrc.percorso_storage })
    );
    expect(Buffer.from(await rawObj.Body!.transformToByteArray()).toString('utf8')).not.toContain(secretText);

    // Download verificato SHA-256
    const dlRes = await documentDownloadGet(
      new Request(`http://localhost/api/documents/${docSrc.id_documento}/download`, { headers: { cookie: cookieA } }),
      { params: Promise.resolve({ id: String(docSrc.id_documento) }) }
    );
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(await dlRes.text()).toBe(secretText);

    // Upload tradotto Admin + bozza Admin
    const fdTrad = new FormData();
    fdTrad.append('file', new File(['Traduzione consegnata'], 'tradotto.txt', { type: 'text/plain' }));
    fdTrad.append('id_incarico', String(inc.id_incarico));
    fdTrad.append('tipo_ruolo', 'tradotto');
    const docTrad = (
      await (
        await documentsPost(new Request('http://localhost/api/documents', { method: 'POST', headers: { cookie: cookieAdmin }, body: fdTrad }))
      ).json()
    ).documento;

    const fdDraft = new FormData();
    fdDraft.append('file', new File(['Bozza temporanea'], 'bozza.txt', { type: 'text/plain' }));
    fdDraft.append('id_incarico', String(inc.id_incarico));
    fdDraft.append('tipo_ruolo', 'bozza');
    const docDraft = (
      await (
        await documentsPost(new Request('http://localhost/api/documents', { method: 'POST', headers: { cookie: cookieAdmin }, body: fdDraft }))
      ).json()
    ).documento;

    // DP consentita su bozza (rimossa da DB e MinIO)
    expect(
      (
        await documentDelete(
          makeJsonReq(`http://localhost/api/documents/${docDraft.id_documento}`, 'DELETE', undefined, cookieAdmin),
          { params: Promise.resolve({ id: String(docDraft.id_documento) }) }
        )
      ).status
    ).toBe(200);
    expect(await prisma.documento.findUnique({ where: { id_documento: docDraft.id_documento } })).toBeNull();
    await expect(
      getS3Client().send(new HeadObjectCommand({ Bucket: process.env.S3_BUCKET || 'linguadesk-private', Key: docDraft.percorso_storage }))
    ).rejects.toThrow();

    // DP bloccata su sorgente e tradotto -> 403
    expect(
      (
        await documentDelete(
          makeJsonReq(`http://localhost/api/documents/${docSrc.id_documento}`, 'DELETE', undefined, cookieAdmin),
          { params: Promise.resolve({ id: String(docSrc.id_documento) }) }
        )
      ).status
    ).toBe(403);
    expect(
      (
        await documentDelete(
          makeJsonReq(`http://localhost/api/documents/${docTrad.id_documento}`, 'DELETE', undefined, cookieAdmin),
          { params: Promise.resolve({ id: String(docTrad.id_documento) }) }
        )
      ).status
    ).toBe(403);
  });

  it('TC-10: flusso NDA probatorio completo (timestamp, IP reale, SHA-256 verificato, immutabilità)', async () => {
    const cookieA = await authCookie(clientAId, 'cliente', 'clientea@test.it');
    const cookieAdmin = await authCookie(adminId, 'mediatrice', 'elena.rossi@linguadesk.it');
    const inc = await prisma.incarico.findFirstOrThrow({ where: { id_cliente: clientAId, attivo: true } });

    const ndaCreated = await ndaPost(makeJsonReq('http://localhost/api/nda', 'POST', { id_incarico: inc.id_incarico }, cookieAdmin));
    expect(ndaCreated.status).toBe(201);
    const nda1 = (await ndaCreated.json()).nda;
    expect(nda1.stato_firma).toBe('in_attesa_cliente');

    const ndaSignedRes = await ndaSignPost(
      makeJsonReq(
        `http://localhost/api/nda/${nda1.id_nda}/sign`,
        'POST',
        { accettato: true, firmatario_nome: 'Marco Verdi' },
        cookieA,
        { 'x-real-ip': '203.0.113.42' }
      ),
      { params: Promise.resolve({ id: String(nda1.id_nda) }) }
    );
    expect(ndaSignedRes.status).toBe(200);
    const nda2 = (await ndaSignedRes.json()).nda;
    expect(nda2.stato_firma).toBe('firmato_cliente');
    expect(nda2.ip_firmatario_cliente).toBe('203.0.113.42');
    expect(nda2.timestamp_firma_cliente).toBeTruthy();
    expect(nda2.hash_doc_firmato).toHaveLength(64);

    // Ri-firma negata -> 409
    expect(
      (
        await ndaSignPost(
          makeJsonReq(`http://localhost/api/nda/${nda1.id_nda}/sign`, 'POST', { accettato: true, firmatario_nome: 'Marco Verdi' }, cookieA),
          { params: Promise.resolve({ id: String(nda1.id_nda) }) }
        )
      ).status
    ).toBe(409);

    const ndaCounter = await ndaCountersignPost(
      makeJsonReq(`http://localhost/api/nda/${nda1.id_nda}/countersign`, 'POST', undefined, cookieAdmin),
      { params: Promise.resolve({ id: String(nda1.id_nda) }) }
    );
    expect(ndaCounter.status).toBe(200);
    const ndaFinal = (await ndaCounter.json()).nda;
    expect(ndaFinal.stato_firma).toBe('controfirmato');
    expect(ndaFinal.timestamp_controfirma_mediatrice).toBeTruthy();

    // Download NDA con verifica SHA-256 -> 200 %PDF-
    const dlNda = await ndaDownloadGet(
      new Request(`http://localhost/api/nda/${nda1.id_nda}/download`, { headers: { cookie: cookieA } }),
      { params: Promise.resolve({ id: String(nda1.id_nda) }) }
    );
    expect(dlNda.status).toBe(200);
    expect(Buffer.from(await dlNda.arrayBuffer()).subarray(0, 5).toString('ascii')).toBe('%PDF-');

    // Immutabilità post-firma
    expect((await ndaDelete(makeJsonReq(`http://localhost/api/nda/${nda1.id_nda}`, 'DELETE', undefined, cookieAdmin))).status).toBe(403);
    expect((await ndaPatch(makeJsonReq(`http://localhost/api/nda/${nda1.id_nda}`, 'PATCH', {}, cookieAdmin))).status).toBe(403);
  });

  it('TC-11: preventivi asincroni (calcolo auto parola/cartella, PDF, rifiuto, DL non saldato vs saldato)', async () => {
    const cookieA = await authCookie(clientAId, 'cliente', 'clientea@test.it');
    const cookieAdmin = await authCookie(adminId, 'mediatrice', 'elena.rossi@linguadesk.it');
    const tradInc = await prisma.traduzioneAsincrona.findFirstOrThrow({
      where: { incarico: { id_cliente: clientAId, attivo: true } },
    });

    // Preventivo 1 con calcolo automatico da quantita_metrica * tariffa_base -> Cliente rifiuta + Admin DL consentita
    const q1Res = await quotesPost(
      makeJsonReq(
        'http://localhost/api/quotes',
        'POST',
        {
          id_incarico: tradInc.id_incarico,
          aliquota_iva: 22,
          data_validita: new Date(Date.now() + 10 * 86400000).toISOString(),
          stato_approvazione: 'inviato',
        },
        cookieAdmin
      )
    );
    expect(q1Res.status).toBe(201);
    const q1 = (await q1Res.json()).quote;
    expect(Number(q1.importo_totale)).toBeGreaterThan(Number(q1.importo_netto));

    // Download PDF preventivo
    const qPdf = await quoteDownloadGet(
      new Request(`http://localhost/api/quotes/${q1.id_preventivo}/download`, { headers: { cookie: cookieA } }),
      { params: Promise.resolve({ id: String(q1.id_preventivo) }) }
    );
    expect(qPdf.status).toBe(200);
    expect(Buffer.from(await qPdf.arrayBuffer()).subarray(0, 5).toString('ascii')).toBe('%PDF-');

    // Cliente prova azione non consentita ('cancel') -> 403
    expect(
      (
        await quotePatch(
          makeJsonReq(`http://localhost/api/quotes/${q1.id_preventivo}`, 'PATCH', { action: 'cancel' }, cookieA),
          { params: Promise.resolve({ id: String(q1.id_preventivo) }) }
        )
      ).status
    ).toBe(403);

    // Cliente rifiuta -> 'rifiutato'
    expect(
      (
        await quotePatch(
          makeJsonReq(`http://localhost/api/quotes/${q1.id_preventivo}`, 'PATCH', { action: 'reject' }, cookieA),
          { params: Promise.resolve({ id: String(q1.id_preventivo) }) }
        )
      ).status
    ).toBe(200);

    // Admin DL su preventivo non saldato -> 200 'annullato'
    const dlUnpaid = await quoteDelete(
      makeJsonReq(`http://localhost/api/quotes/${q1.id_preventivo}`, 'DELETE', undefined, cookieAdmin),
      { params: Promise.resolve({ id: String(q1.id_preventivo) }) }
    );
    expect(dlUnpaid.status).toBe(200);
    expect((await dlUnpaid.json()).quote.stato_approvazione).toBe('annullato');

    // Preventivo 2 saldato -> Admin DL bloccata (409)
    const q2 = (
      await (
        await quotesPost(
          makeJsonReq(
            'http://localhost/api/quotes',
            'POST',
            {
              id_incarico: tradInc.id_incarico,
              importo_netto: 200,
              aliquota_iva: 22,
              data_validita: new Date(Date.now() + 10 * 86400000).toISOString(),
              stato_approvazione: 'inviato',
            },
            cookieAdmin
          )
        )
      ).json()
    ).quote;
    expect(Number(q2.importo_totale)).toBe(244);

    await quotePatch(
      makeJsonReq(`http://localhost/api/quotes/${q2.id_preventivo}`, 'PATCH', { action: 'accept' }, cookieA),
      { params: Promise.resolve({ id: String(q2.id_preventivo) }) }
    );
    const tx = (
      await (
        await checkoutPost(
          makeJsonReq('http://localhost/api/payments/checkout', 'POST', { id_preventivo: q2.id_preventivo }, cookieA)
        )
      ).json()
    ).transazione;
    const whBody = JSON.stringify({
      id_gateway_esterno: tx.id_gateway_esterno,
      id_transazione: tx.id_transazione,
      event_type: 'payment.succeeded',
    });
    await webhookPost(makeJsonReq('http://localhost/api/webhooks/payment', 'POST', whBody, undefined, { 'x-linguadesk-signature': signWebhookPayload(whBody) }));

    expect(
      (
        await quoteDelete(
          makeJsonReq(`http://localhost/api/quotes/${q2.id_preventivo}`, 'DELETE', undefined, cookieAdmin),
          { params: Promise.resolve({ id: String(q2.id_preventivo) }) }
        )
      ).status
    ).toBe(409);
  });

  it('TC-12: integrità contabile (transazioni sola lettura, DP fattura vietata, storno U* preserva tupla e PDF storico)', async () => {
    const cookieAdmin = await authCookie(adminId, 'mediatrice', 'elena.rossi@linguadesk.it');
    const fattura = await prisma.fattura.findFirstOrThrow({ where: { stato_fattura: 'emessa' } });

    expect((await paymentPatch(makeJsonReq(`http://localhost/api/payments/${fattura.id_transazione}`, 'PATCH', {}, cookieAdmin))).status).toBe(403);
    expect((await paymentDelete(makeJsonReq(`http://localhost/api/payments/${fattura.id_transazione}`, 'DELETE', undefined, cookieAdmin))).status).toBe(403);
    expect((await invoiceDelete(makeJsonReq(`http://localhost/api/invoices/${fattura.id_fattura}`, 'DELETE', undefined, cookieAdmin))).status).toBe(403);

    const stornoRes = await invoicePatch(
      makeJsonReq(`http://localhost/api/invoices/${fattura.id_fattura}`, 'PATCH', { action: 'storna' }, cookieAdmin),
      { params: Promise.resolve({ id: String(fattura.id_fattura) }) }
    );
    expect(stornoRes.status).toBe(200);
    expect((await stornoRes.json()).invoice.stato_fattura).toBe('stornata');

    // Verifica tupla e PDF storico preservati
    const persisted = await prisma.fattura.findUniqueOrThrow({ where: { id_fattura: fattura.id_fattura } });
    expect(persisted.numero_fattura).toBe(fattura.numero_fattura);
    const dlStornata = await invoiceDownloadGet(
      new Request(`http://localhost/api/invoices/${fattura.id_fattura}/download`, { headers: { cookie: cookieAdmin } }),
      { params: Promise.resolve({ id: String(fattura.id_fattura) }) }
    );
    expect(dlStornata.status).toBe(200);
    expect(Buffer.from(await dlStornata.arrayBuffer()).subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });

  it('TC-13: RLS isolamento cross-tenant su TUTTE le 5 entità + GET/POST/PATCH + regressioni CRIT-01/CRIT-03/ALTA-01', async () => {
    const cookieA = await authCookie(clientAId, 'cliente', 'clientea@test.it');
    const cookieB = await authCookie(clientBId, 'cliente', 'clienteb@test.de');
    const cookieAdmin = await authCookie(adminId, 'mediatrice', 'elena.rossi@linguadesk.it');

    const incA = await prisma.incarico.findFirstOrThrow({ where: { id_cliente: clientAId, attivo: true } });
    const docA = await prisma.documento.findFirstOrThrow({ where: { incarico: { id_cliente: clientAId } } });
    const ndaA = await prisma.accordoNda.findFirstOrThrow({ where: { incarico: { id_cliente: clientAId } } });
    const fatA = await prisma.fattura.findFirstOrThrow({ where: { transazione: { preventivo: { incarico: { id_cliente: clientAId } } } } });
    const prevA = await prisma.preventivo.findFirstOrThrow({ where: { incarico: { id_cliente: clientAId } } });
    const txA = await prisma.transazionePagamento.findFirstOrThrow({ where: { preventivo: { incarico: { id_cliente: clientAId } } } });

    // 1. INCARICO cross-tenant GET -> 404
    expect((await incaricoGet(makeJsonReq(`http://localhost/api/incarichi/${incA.id_incarico}`, 'GET', undefined, cookieB), { params: Promise.resolve({ id: String(incA.id_incarico) }) })).status).toBe(404);

    // 2. DOCUMENTO cross-tenant GET download e POST upload -> 404
    expect((await documentDownloadGet(new Request(`http://localhost/api/documents/${docA.id_documento}/download`, { headers: { cookie: cookieB } }), { params: Promise.resolve({ id: String(docA.id_documento) }) })).status).toBe(404);
    const fdCross = new FormData();
    fdCross.append('file', new File(['hack'], 'hack.txt', { type: 'text/plain' }));
    fdCross.append('id_incarico', String(incA.id_incarico));
    fdCross.append('tipo_ruolo', 'sorgente');
    expect((await documentsPost(new Request('http://localhost/api/documents', { method: 'POST', headers: { cookie: cookieB }, body: fdCross }))).status).toBe(404);

    // 3. NDA cross-tenant GET download e POST sign -> 404
    expect((await ndaDownloadGet(new Request(`http://localhost/api/nda/${ndaA.id_nda}/download`, { headers: { cookie: cookieB } }), { params: Promise.resolve({ id: String(ndaA.id_nda) }) })).status).toBe(404);
    expect((await ndaSignPost(makeJsonReq(`http://localhost/api/nda/${ndaA.id_nda}/sign`, 'POST', { accettato: true, firmatario_nome: 'Hans' }, cookieB), { params: Promise.resolve({ id: String(ndaA.id_nda) }) })).status).toBe(404);

    // 4. FATTURA cross-tenant GET download e elenco -> 404 / zero leakage
    expect((await invoiceDownloadGet(new Request(`http://localhost/api/invoices/${fatA.id_fattura}/download`, { headers: { cookie: cookieB } }), { params: Promise.resolve({ id: String(fatA.id_fattura) }) })).status).toBe(404);
    const invListB = await (await invoicesGet(makeJsonReq('http://localhost/api/invoices', 'GET', undefined, cookieB))).json();
    expect(invListB.invoices.some((i: { id_fattura: number }) => i.id_fattura === fatA.id_fattura)).toBe(false);

    // 5. NOTIFICA cross-tenant (zero notifiche Cliente A in GET /api/notifications di B, e zero notifiche Admin in GET /api/incarichi/[id] di A - ALTA-01)
    const notifsB = await (await notificationsGet(makeJsonReq('http://localhost/api/notifications', 'GET', undefined, cookieB))).json();
    expect(notifsB.notifications.every((n: { id_utente: number }) => n.id_utente === clientBId)).toBe(true);

    const incDetailA = await (
      await incaricoGet(makeJsonReq(`http://localhost/api/incarichi/${incA.id_incarico}`, 'GET', undefined, cookieA), {
        params: Promise.resolve({ id: String(incA.id_incarico) }),
      })
    ).json();
    expect(incDetailA.incarico.notifiche.every((n: { id_utente: number }) => n.id_utente === clientAId)).toBe(true);

    // 6. PREVENTIVO cross-tenant PATCH & checkout POST -> 404
    expect((await quotePatch(makeJsonReq(`http://localhost/api/quotes/${prevA.id_preventivo}`, 'PATCH', { action: 'accept' }, cookieB), { params: Promise.resolve({ id: String(prevA.id_preventivo) }) })).status).toBe(404);
    expect((await checkoutPost(makeJsonReq('http://localhost/api/payments/checkout', 'POST', { id_preventivo: prevA.id_preventivo }, cookieB))).status).toBe(404);

    // Regressione CRIT-01: Cliente non può simulare refunded né release_hold
    expect((await simulatePost(makeJsonReq('http://localhost/api/payments/simulate', 'POST', { id_transazione: txA.id_transazione, outcome: 'refunded' }, cookieA))).status).toBe(403);
    expect((await simulatePost(makeJsonReq('http://localhost/api/payments/simulate', 'POST', { id_transazione: txA.id_transazione, outcome: 'failed', release_hold: true }, cookieA))).status).toBe(403);

    // Regressione CRIT-03: PATCH /api/admin/clients/[id] non espone mai password_hash
    const patchCliRes = await adminClientPatch(
      makeJsonReq(`http://localhost/api/admin/clients/${clientAId}`, 'PATCH', { telefono: '+39080111222' }, cookieAdmin),
      { params: Promise.resolve({ id: String(clientAId) }) }
    );
    expect(patchCliRes.status).toBe(200);
    expect(JSON.stringify(await patchCliRes.json())).not.toContain('password_hash');
  });

  it('TC-14: regole Admin (blocco auto-DL su profile e clients, blocco DP su slot prenotato/bloccato, DP su libero)', async () => {
    const cookieAdmin = await authCookie(adminId, 'mediatrice', 'elena.rossi@linguadesk.it');

    expect((await adminProfileDelete(makeJsonReq('http://localhost/api/admin/profile', 'DELETE', undefined, cookieAdmin))).status).toBe(403);
    expect((await adminClientDelete(makeJsonReq(`http://localhost/api/admin/clients/${adminId}`, 'DELETE', undefined, cookieAdmin), { params: Promise.resolve({ id: String(adminId) }) })).status).toBe(403);
    expect((await prisma.utente.findUniqueOrThrow({ where: { id_utente: adminId } })).attivo).toBe(true);

    const bookedSlot = await prisma.disponibilita.findFirstOrThrow({ where: { stato_slot: 'prenotato' } });
    expect((await adminSlotDelete(makeJsonReq(`http://localhost/api/admin/availability/${bookedSlot.id_disponibilita}`, 'DELETE', undefined, cookieAdmin), { params: Promise.resolve({ id: String(bookedSlot.id_disponibilita) }) })).status).toBe(409);

    const blockedSlot = await prisma.disponibilita.findFirstOrThrow({ where: { stato_slot: 'bloccato' } });
    expect((await adminSlotDelete(makeJsonReq(`http://localhost/api/admin/availability/${blockedSlot.id_disponibilita}`, 'DELETE', undefined, cookieAdmin), { params: Promise.resolve({ id: String(blockedSlot.id_disponibilita) }) })).status).toBe(409);

    const freeSlot = await prisma.disponibilita.findFirstOrThrow({ where: { stato_slot: 'libero', prenotazioni: { none: {} } } });
    expect((await adminSlotDelete(makeJsonReq(`http://localhost/api/admin/availability/${freeSlot.id_disponibilita}`, 'DELETE', undefined, cookieAdmin), { params: Promise.resolve({ id: String(freeSlot.id_disponibilita) }) })).status).toBe(200);
    expect(await prisma.disponibilita.findUnique({ where: { id_disponibilita: freeSlot.id_disponibilita } })).toBeNull();
  });

  it('TC-15: CRM & KPI Analytics con clienti IT/DE/FR, esattamente 5 fatture emesse + 1 stornata e calcolo esatto escludendo storni', async () => {
    const cookieAdmin = await authCookie(adminId, 'mediatrice', 'elena.rossi@linguadesk.it');

    // Pulisce fatture/transazioni precedenti per avere dataset matematico esatto (5 emesse + 1 stornata)
    await prisma.fattura.deleteMany({});
    await prisma.transazionePagamento.deleteMany({});
    await prisma.preventivo.deleteMany({});

    const incList = [
      { id_cliente: clientAId, ls: 'it-IT', ld: 'en-GB', net: 100 },
      { id_cliente: clientBId, ls: 'de-DE', ld: 'it-IT', net: 200 },
      { id_cliente: clientCId, ls: 'fr-FR', ld: 'it-IT', net: 300 },
      { id_cliente: clientAId, ls: 'it-IT', ld: 'en-GB', net: 150 },
      { id_cliente: clientCId, ls: 'fr-FR', ld: 'en-GB', net: 250 },
      { id_cliente: clientBId, ls: 'de-DE', ld: 'it-IT', net: 500 }, // questa sarà stornata!
    ];

    for (let i = 0; i < incList.length; i++) {
      const item = incList[i];
      const inc = await prisma.incarico.create({
        data: {
          titolo: `KPI Incarico ${i + 1}`,
          lingua_sorgente: item.ls,
          lingua_destinazione: item.ld,
          attivo: true,
          id_cliente: item.id_cliente,
          id_servizio: asyncServiceId,
        },
      });
      const iva = Math.round(item.net * 22) / 100;
      const tot = item.net + iva;
      const prev = await prisma.preventivo.create({
        data: {
          numero_preventivo: `PREV-KPI-${i + 1}`,
          importo_netto: item.net,
          aliquota_iva: 22,
          importo_totale: tot,
          data_emissione: new Date(),
          data_validita: new Date(Date.now() + 86400000),
          stato_approvazione: 'approvato',
          id_incarico: inc.id_incarico,
        },
      });
      const tx = await prisma.transazionePagamento.create({
        data: {
          importo: tot,
          valuta: 'EUR',
          metodo_pagamento: 'carta_sandbox',
          id_gateway_esterno: `gw_kpi_${i + 1}`,
          stato_transazione: 'completata',
          id_preventivo: prev.id_preventivo,
        },
      });
      await prisma.fattura.create({
        data: {
          numero_fattura: `FAT-KPI-${i + 1}`,
          data_emissione: new Date(),
          imponibile: item.net,
          importo_iva: iva,
          importo_totale: tot,
          stato_fattura: i === 5 ? 'stornata' : 'emessa',
          percorso_pdf_fattura: `invoices/FAT-KPI-${i + 1}.pdf.enc`,
          id_transazione: tx.id_transazione,
        },
      });
    }

    const res = await analyticsGet(makeJsonReq('http://localhost/api/analytics', 'GET', undefined, cookieAdmin));
    expect(res.status).toBe(200);
    const kpi = await res.json();

    // 5 emesse: imponibile = 100+200+300+150+250 = 1000.00; totale = 1220.00 (esclusa la stornata da 610.00!)
    expect(kpi.summary.fattureEmesseCount).toBe(5);
    expect(kpi.summary.fattureStornateCount).toBe(1);
    expect(kpi.summary.revenueImponibile).toBe(1000);
    expect(kpi.summary.revenueTotal).toBe(1220);

    // Geografia IT (con provincia BA), DE, FR
    const countries = kpi.geography.map((g: { nazione: string }) => g.nazione);
    expect(countries).toEqual(expect.arrayContaining(['Italia', 'Germania', 'Francia']));
    expect(kpi.geography.some((g: { provincia: string | null }) => g.provincia === 'BA')).toBe(true);

    // Redditività per servizio valorizzata esattamente a 1220
    expect(kpi.servicesVolume.some((s: { revenueTotal: number }) => s.revenueTotal === 1220)).toBe(true);

    // Filtro temporale ?from=&to=
    const today = new Date().toISOString().slice(0, 10);
    const resFiltered = await analyticsGet(
      makeJsonReq(`http://localhost/api/analytics?from=${today}&to=${today}`, 'GET', undefined, cookieAdmin)
    );
    expect((await resFiltered.json()).summary.revenueTotal).toBe(1220);

    // Date di calendario inesistenti -> 400
    expect(
      (await analyticsGet(makeJsonReq('http://localhost/api/analytics?from=2026-02-31', 'GET', undefined, cookieAdmin))).status
    ).toBe(400);
  });

  it('Regressioni Round-2: webhook concorrenti, reset-password monouso, DELETE incarico libera slot, .doc magic bytes', async () => {
    const cookieA = await authCookie(clientAId, 'cliente', 'clientea@test.it');
    const cookieAdmin = await authCookie(adminId, 'mediatrice', 'elena.rossi@linguadesk.it');

    // 1. Webhook payment.succeeded concorrenti (Promise.all) -> 1 sola fattura, zero P2002
    const concSlot = await prisma.disponibilita.create({
      data: {
        data_inizio: new Date(Date.now() + 86400000 * 50),
        data_fine: new Date(Date.now() + 86400000 * 50 + 3600000),
        stato_slot: 'libero',
        id_mediatrice: adminId,
      },
    });
    const bk = await (
      await bookingsPost(
        makeJsonReq(
          'http://localhost/api/bookings',
          'POST',
          { id_disponibilita: concSlot.id_disponibilita, id_servizio: syncServiceId, titolo: 'Race Webhook', lingua_sorgente: 'it-IT' },
          cookieA
        )
      )
    ).json();
    const tx = (
      await (
        await checkoutPost(
          makeJsonReq('http://localhost/api/payments/checkout', 'POST', { id_preventivo: bk.preventivo.id_preventivo }, cookieA)
        )
      ).json()
    ).transazione;
    const rawBody = JSON.stringify({
      id_gateway_esterno: tx.id_gateway_esterno,
      id_transazione: tx.id_transazione,
      event_type: 'payment.succeeded',
    });
    const sig = signWebhookPayload(rawBody);
    const [wh1, wh2] = await Promise.all([
      webhookPost(makeJsonReq('http://localhost/api/webhooks/payment', 'POST', rawBody, undefined, { 'x-linguadesk-signature': sig })),
      webhookPost(makeJsonReq('http://localhost/api/webhooks/payment', 'POST', rawBody, undefined, { 'x-linguadesk-signature': sig })),
    ]);
    expect([wh1.status, wh2.status]).toEqual([200, 200]);
    expect(await prisma.fattura.count({ where: { id_transazione: tx.id_transazione } })).toBe(1);

    // 2. DELETE /api/incarichi/[id] libera lo slot prenotato e rifiuta payment.succeeded tardivo (409)
    const delSlot = await prisma.disponibilita.create({
      data: {
        data_inizio: new Date(Date.now() + 86400000 * 55),
        data_fine: new Date(Date.now() + 86400000 * 55 + 3600000),
        stato_slot: 'libero',
        id_mediatrice: adminId,
      },
    });
    const bkDel = await (
      await bookingsPost(
        makeJsonReq(
          'http://localhost/api/bookings',
          'POST',
          { id_disponibilita: delSlot.id_disponibilita, id_servizio: syncServiceId, titolo: 'Delete Cascade', lingua_sorgente: 'it-IT' },
          cookieA
        )
      )
    ).json();
    const txDel = (
      await (
        await checkoutPost(
          makeJsonReq('http://localhost/api/payments/checkout', 'POST', { id_preventivo: bkDel.preventivo.id_preventivo }, cookieA)
        )
      ).json()
    ).transazione;
    const delRes = await incaricoDelete(
      makeJsonReq(`http://localhost/api/incarichi/${bkDel.incarico.id_incarico}`, 'DELETE', undefined, cookieAdmin),
      { params: Promise.resolve({ id: String(bkDel.incarico.id_incarico) }) }
    );
    expect(delRes.status).toBe(200);
    expect((await prisma.disponibilita.findUniqueOrThrow({ where: { id_disponibilita: delSlot.id_disponibilita } })).stato_slot).toBe('libero');

    const lateBody = JSON.stringify({
      id_gateway_esterno: txDel.id_gateway_esterno,
      id_transazione: txDel.id_transazione,
      event_type: 'payment.succeeded',
    });
    const lateWh = await webhookPost(
      makeJsonReq('http://localhost/api/webhooks/payment', 'POST', lateBody, undefined, {
        'x-linguadesk-signature': signWebhookPayload(lateBody),
      })
    );
    expect(lateWh.status).toBe(409);

    // 3. Reset password strettamente monouso (riutilizzo -> 401)
    const rpReq = await resetPasswordPost(
      makeJsonReq('http://localhost/api/auth/reset-password', 'POST', { email: 'clientec@test.fr' })
    );
    expect(rpReq.status).toBe(200);
    const notifReset = await prisma.notifica.findFirstOrThrow({
      where: { id_utente: clientCId, tipo_evento: 'RECUPERO_PASSWORD' },
      orderBy: { id_notifica: 'desc' },
    });
    expect(notifReset.stato_invio).toBe('inviata');
    const userC = await prisma.utente.findUniqueOrThrow({ where: { id_utente: clientCId } });
    const pwdFp = crypto.createHash('sha256').update(userC.password_hash).digest('hex').slice(0, 16);
    const resetToken = await signPasswordResetToken(userC.id_utente, userC.email, pwdFp);

    const firstReset = await resetPasswordPatch(
      makeJsonReq('http://localhost/api/auth/reset-password', 'PATCH', { token: resetToken, password: 'NuovaPassword123!' })
    );
    expect(firstReset.status).toBe(200);
    const replayReset = await resetPasswordPatch(
      makeJsonReq('http://localhost/api/auth/reset-password', 'PATCH', { token: resetToken, password: 'AltraPassword456!' })
    );
    expect(replayReset.status).toBe(401);

    // 4. .doc con magic bytes spoofed -> 400
    const fdDoc = new FormData();
    fdDoc.append('file', new File([Buffer.from('NOT_OLE2_BINARY')], 'falso.doc', { type: 'application/msword' }));
    fdDoc.append('id_incarico', String(bk.incarico.id_incarico));
    fdDoc.append('tipo_ruolo', 'sorgente');
    expect(
      (await documentsPost(new Request('http://localhost/api/documents', { method: 'POST', headers: { cookie: cookieA }, body: fdDoc }))).status
    ).toBe(400);

    // 5. Regressioni Round-3: due prenotazioni concorrenti su slot distinti (ReadCommitted nextSequentialCode) + blocco doppia fattura su transazione sorella (409)
    const [slotR1, slotR2] = await Promise.all([
      prisma.disponibilita.create({
        data: {
          data_inizio: new Date(Date.now() + 86400000 * 60),
          data_fine: new Date(Date.now() + 86400000 * 60 + 3600000),
          stato_slot: 'libero',
          id_mediatrice: adminId,
        },
      }),
      prisma.disponibilita.create({
        data: {
          data_inizio: new Date(Date.now() + 86400000 * 61),
          data_fine: new Date(Date.now() + 86400000 * 61 + 3600000),
          stato_slot: 'libero',
          id_mediatrice: adminId,
        },
      }),
    ]);
    const [resR1, resR2] = await Promise.all([
      bookingsPost(
        makeJsonReq(
          'http://localhost/api/bookings',
          'POST',
          { id_disponibilita: slotR1.id_disponibilita, id_servizio: syncServiceId, titolo: 'Seq Conc 1', lingua_sorgente: 'it-IT' },
          cookieA
        )
      ),
      bookingsPost(
        makeJsonReq(
          'http://localhost/api/bookings',
          'POST',
          { id_disponibilita: slotR2.id_disponibilita, id_servizio: syncServiceId, titolo: 'Seq Conc 2', lingua_sorgente: 'it-IT' },
          cookieA
        )
      ),
    ]);
    expect([resR1.status, resR2.status]).toEqual([201, 201]);
    const [jR1, jR2] = await Promise.all([resR1.json(), resR2.json()]);
    expect(jR1.preventivo.numero_preventivo).not.toBe(jR2.preventivo.numero_preventivo);

    // Due transazioni sorelle sullo stesso preventivo: la prima paga (200), la seconda deve essere rifiutata (409)
    const sibTx1 = (await (await checkoutPost(makeJsonReq('http://localhost/api/payments/checkout', 'POST', { id_preventivo: jR1.preventivo.id_preventivo }, cookieA))).json()).transazione;
    const sibTx2 = (await (await checkoutPost(makeJsonReq('http://localhost/api/payments/checkout', 'POST', { id_preventivo: jR1.preventivo.id_preventivo }, cookieA))).json()).transazione;
    const sibBody1 = JSON.stringify({ id_gateway_esterno: sibTx1.id_gateway_esterno, id_transazione: sibTx1.id_transazione, event_type: 'payment.succeeded' });
    const sibBody2 = JSON.stringify({ id_gateway_esterno: sibTx2.id_gateway_esterno, id_transazione: sibTx2.id_transazione, event_type: 'payment.succeeded' });
    expect((await webhookPost(makeJsonReq('http://localhost/api/webhooks/payment', 'POST', sibBody1, undefined, { 'x-linguadesk-signature': signWebhookPayload(sibBody1) }))).status).toBe(200);
    expect((await webhookPost(makeJsonReq('http://localhost/api/webhooks/payment', 'POST', sibBody2, undefined, { 'x-linguadesk-signature': signWebhookPayload(sibBody2) }))).status).toBe(409);
    expect(await prisma.fattura.count({ where: { transazione: { id_preventivo: jR1.preventivo.id_preventivo } } })).toBe(1);
  });
});
