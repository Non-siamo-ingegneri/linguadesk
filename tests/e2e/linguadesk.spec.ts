import { expect, test } from '@playwright/test';

test('TC-01, TC-02 e flusso end-to-end F1–F6 multi-browser + WCAG (TC-16)', async ({ page }) => {
  // 1. Verifica endpoint /api/health (MySQL + MinIO)
  const healthRes = await page.request.get('/api/health');
  expect(healthRes.status()).toBe(200);
  await expect(healthRes.json()).resolves.toMatchObject({
    status: 'ok',
    database: 'up',
    storage: 'up',
  });

  // 2. Guardia RBAC middleware: anonimo su /cliente/booking -> /auth/login?next=...
  await page.goto('/cliente/booking');
  await expect(page).toHaveURL(/\/auth\/login\?next=%2Fcliente%2Fbooking/);

  const openNavIfMobile = async () => {
    const toggle = page.getByRole('button', { name: /menu di navigazione/i });
    if (await toggle.isVisible()) {
      await toggle.click();
    }
  };

  // 3. TC-01: Vetrina pubblica, skip-link visibile al focus tastiera (WCAG 2.4.1), Servizi, Calendario
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Elena Rossi');
  await page.keyboard.press('Tab');
  const skipLink = page.getByRole('link', { name: 'Salta al contenuto principale' });
  await expect(skipLink).toBeFocused();
  const skipBox = await skipLink.boundingBox();
  expect((skipBox?.width ?? 0) > 20 && (skipBox?.height ?? 0) > 10).toBe(true);

  await openNavIfMobile();
  await page.getByRole('link', { name: 'Servizi', exact: true }).click();
  await expect(page).toHaveURL(/\/servizi/);
  await openNavIfMobile();
  await page.getByRole('link', { name: 'Calendario', exact: true }).click();
  await expect(page).toHaveURL(/\/calendario/);

  // 4. TC-02: Registrazione nuovo cliente
  const uniqueEmail = `e2e.${Date.now()}.${Math.random().toString(36).slice(2, 6)}@linguadesk.it`;
  const uniqueCf = `E2E${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 90 + 10)}`;
  await page.goto('/auth/registrazione', { waitUntil: 'networkidle' });
  await page.fill('#nome', 'Giulia');
  await expect(page.locator('#nome')).toHaveValue('Giulia');
  await page.fill('#cognome', 'Bianchi');
  await page.fill('#email', uniqueEmail);
  await page.fill('#password', 'Password123!');
  await page.fill('#cf_piva', uniqueCf);
  await page.fill('#indirizzo', 'Via Cavour 12');
  await page.fill('#cap', '70121');
  await page.fill('#citta', 'Bari');
  await page.fill('#nazione', 'Italia');
  await page.getByRole('button', { name: 'Crea Account Cliente' }).click();

  await expect(page).toHaveURL(/\/cliente\/dashboard/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Benvenuto, Giulia');

  // 5. F1/F4/F5: Booking + anteprima preventivo + checkout sandbox + download PDF fattura (%PDF-)
  await page.goto('/cliente/booking', { waitUntil: 'networkidle' });
  await page.fill('#bk-title', 'Sessione E2E Playwright');
  await page.getByRole('button', { name: 'Conferma prenotazione e genera preventivo' }).click();
  await expect(page).toHaveURL(/\/cliente\/incarichi\/\d+/);
  const incaricoUrl = page.url();
  const incaricoId = incaricoUrl.split('/').pop()!;

  await page.getByRole('button', { name: 'Paga ora online' }).click();
  await expect(page).toHaveURL(/\/cliente\/pagamenti\/checkout\/\d+/);
  await page.getByRole('button', { name: 'Simula Pagamento Riuscito' }).click();
  await expect(page).toHaveURL(/\/cliente\/fatture/);
  await expect(page.locator('table')).toContainText('FAT-');

  const pdfHref = await page.getByRole('link', { name: 'Scarica PDF' }).first().getAttribute('href');
  expect(pdfHref).toBeTruthy();
  const invDownload = await page.request.get(pdfHref!);
  expect(invDownload.status()).toBe(200);
  expect(Buffer.from(await invDownload.body()).subarray(0, 5).toString('ascii')).toBe('%PDF-');

  // 6. F2: Creazione Traduzione Asincrona
  await page.goto('/cliente/traduzioni', { waitUntil: 'networkidle' });
  await page.fill('#tr-titolo', 'Contratto E2E Traduzione');
  await page.getByRole('button', { name: 'Invia richiesta di traduzione' }).click();
  await expect(page.locator('table')).toContainText('Contratto E2E Traduzione');

  // 7. Logout e Login Admin (F3 NDA + F6 Dashboard KPI)
  await page.getByRole('button', { name: 'Esci' }).click();
  await expect(page).toHaveURL(/\/auth\/login/);
  await page.fill('#email', 'elena.rossi@linguadesk.it');
  await page.fill('#password', 'AdminLinguaDesk2026!');
  await page.getByRole('button', { name: 'Accedi' }).click();

  await expect(page).toHaveURL(/\/admin\/dashboard/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Dashboard Admin & KPI CRM');
  await expect(page.locator('body')).toContainText('Fatturato Emesse');

  // Admin genera NDA sull'incarico prenotato
  await page.goto(`/admin/incarichi/${incaricoId}`);
  await page.getByRole('button', { name: 'Genera NDA PDF' }).click();
  await expect(page.locator('body')).toContainText('in attesa cliente');
});
