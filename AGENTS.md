# AGENTS.md — LinguaDesk

Questo file definisce le regole architetturali, di dominio, sicurezza e qualità per l'implementazione di **LinguaDesk** nella directory del codice (`C:\Users\ruggi\Downloads\progetto-web`).
L'unica fonte di verità delle specifiche è `DocumentazioneLinguaDesk_revisionato_copertina_25_definitivo.docx`. Non introdurre entità, stati, rotte o tecnologie in conflitto con quanto specificato qui.

---

## 1. Contesto e Macro-funzionalità (F1–F6)

LinguaDesk è un'applicazione web gestionale **single-tenant** per una **Mediatrice Linguistica** freelance (unico Admin), che copre l'intero ciclo di servizio dall'acquisizione cliente alla fatturazione:

- **F1 — Vetrina e Booking Sincrono**: profilo pubblico della mediatrice, catalogo servizi attivi, calendario slot liberi, prenotazione sessioni live (interpretariato/consulenze), preventivo automatico da listino, rilascio link meeting alla conferma pagamento.
- **F2 — Workflow Asincrono**: traduzioni testuali tracciate tramite state machine (`da_prendere_in_carico`, `in_traduzione`, `in_revisione`, `consegnato`, `annullato`) e monitoraggio scadenze.
- **F3 — Gestione Documentale e Sicurezza**: upload/download cifrato **AES-256-GCM** con verifica integrità **SHA-256** su Object Storage privato + flusso probatorio **NDA** (generazione Admin → firma Cliente → controfirma Admin).
- **F4 — Preventivazione, Pagamenti e Fatturazione**: preventivi dinamici (`parola`/`cartella`) per traduzioni e automatici (`ora`/`sessione`) per prenotazioni, pagamenti online via gateway ospitato con webhook HMAC idempotente, fatturazione PDF fiscale dai dati cliente.
- **F5 — Integrazione API Videoconferenze**: generazione automatica link meeting (Google Meet / Zoom) alla conferma del pagamento sincrono.
- **F6 — CRM e Analisi Dati**: gestione anagrafiche clienti, log notifiche e solleciti manuali, KPI su volumi, distribuzione geografica, coppie linguistiche BCP-47 e redditività (escludendo fatture stornate).

---

## 2. Stack Tecnologico e Infrastruttura (Three-Tier — 100% Locale)

L'intero stack deve poter girare **completamente in locale** (progetto universitario) senza dipendere da account cloud esterni:

- **Frontend (Tier 1)**: HTML5 semantico, CSS3 con **Tailwind CSS 4**, **TypeScript 5.x**, **React 19**, **Next.js 15 (App Router)** (Server Components + Client Components).
- **Backend (Tier 2 — DMZ)**: **Node.js 22 LTS**, Next.js 15 Route Handlers RESTful + Server Actions, validazione payload con **Zod**, **Prisma ORM 6.x**.
- **Reverse Proxy (Tier 2 — DMZ)**: **Nginx 1.27 (Alpine)** — unico punto esposto (80→443), terminazione TLS 1.3, Brotli/Gzip, rate limiting e security headers (`HSTS`, `CSP`, `X-Frame-Options`, `Referrer-Policy`).
- **Data Layer (Tier 3 — Rete Privata)**:
  - **MySQL 8.4 LTS (InnoDB)**: dati strutturati, transazioni ACID, lock pessimistici `FOR UPDATE`, vincoli `FK`/`UNIQUE`/`CHECK`, 15 domini `ENUM`.
  - **MinIO (S3 API) locale**: container Docker self-hosted su `private_net` (porta 9000, volume `minio_data`) per file binari cifrati AES-256-GCM (documenti, PDF NDA, PDF fatture). **Nessun BLOB nel DBMS.**
  - **phpMyAdmin 5.2 / Prisma Studio**: solo in ambiente locale (`--profile dev`, legato a `127.0.0.1:8080`), mai esposti in DMZ.
- **Containerizzazione**: Docker 26+ / Docker Compose v2 con due reti segregate: `dmz_net` (`nginx`, `app`) e `private_net` (`app`, `mysql`, `minio`).
- **Integrazioni Esterne (pattern Adapter — modalità locale di default)**:
  - **Gateway pagamenti**: adapter Stripe/PayPal con **simulatore/mock locale** (checkout simulato + invio webhook firmato HMAC a `/api/webhooks/payment`).
  - **Videoconferenze**: adapter Google Meet/Zoom con **mock locale** (generazione URL e ID meeting esterno, con retry esponenziale).
  - **Email/Notifiche**: adapter SendGrid/SMTP TLS con **Mailpit locale** in Docker (webmail locale per ispezionare tutte le notifiche e gli allegati PDF).
- **Test**: **Vitest** (Unit), **Vitest + Supertest** su MySQL di test (Integration/API), **Playwright** su Chromium, Firefox e WebKit (E2E desktop/mobile).

---

## 3. Organizzazione del Repository

Seguire rigorosamente questa struttura (Next.js App Router):

- `src/app/(public)/` — vetrina pubblica (`/`, `/chi-sono`, `/servizi`, `/servizi/[id]`, `/calendario`, `/auth/login`, `/auth/registrazione`, `/auth/reset-password`).
- `src/app/cliente/` — area riservata Cliente (`/cliente/*`).
- `src/app/admin/` — console amministrativa Mediatrice (`/admin/*`).
- `src/app/api/**` — Route Handlers REST tipizzati con validazione Zod:
  - `/api/health` (verifica connettività MySQL 8.4 + Object Storage MinIO S3)
  - `/api/auth/*`, `/api/bookings`, `/api/translations`, `/api/documents`, `/api/nda`, `/api/quotes`, `/api/webhooks/payment`, `/api/invoices`, `/api/analytics` (e risorse di supporto per servizi, disponibilità, clienti, notifiche, profilo).
- `src/middleware.ts` — guardie RBAC su `/cliente/*` e `/admin/*`.
- `src/lib/auth/` — hashing bcrypt (cost 12), sessioni JWT/cookie firmati, RBAC, helper `scopedPrisma(session)` per RLS.
- `src/lib/crypto/` — cifratura/decifratura streaming AES-256-GCM (IV 96-bit, tag 128-bit) e hashing SHA-256.
- `src/lib/billing/` — motore preventivazione EUR/IVA e generazione PDF (preventivi, NDA, fatture).
- `src/lib/integrations/` — adapter disaccoppiati (con implementazione mock locale di default) per Gateway Pagamento, Video API (Google Meet/Zoom) ed Email/Notifiche (SMTP/Mailpit).
- `prisma/schema.prisma`, `prisma/migrations/`, `prisma/seed.ts`.

---

## 4. Modello Dati (14 Tabelle, 15 ENUM, Vincoli e Seed)

### Gerarchie (tabelle separate con PK condivisa = FK verso superclasse)
1. `UTENTE` → `{MEDIATRICE, CLIENTE}` (totale, disgiunta; `id_utente` condiviso).
2. `INCARICO` → `{PRENOTAZIONE_SINCRONA, TRADUZIONE_ASINCRONA}` (totale, disgiunta; `id_incarico` condiviso).

### Le 14 Tabelle e Attributi Chiave
1. **`UTENTE`**: `id_utente` (PK), `email` (VARCHAR 120 UQ NN), `password_hash` (CHAR 60 NN, bcrypt cost 12), `nome` (50 NN), `cognome` (50 NN), `telefono` (25 NULL), `data_registrazione` (DATETIME NN), `attivo` (BOOLEAN NN — cancellazione logica DL).
2. **`MEDIATRICE`**: `id_utente` (PK/FK→UTENTE), `partita_iva` (CHAR 11 UQ NN), `bio_professionale` (TEXT NULL), `lingue_lavoro` (VARCHAR 120 NN, elenco BCP-47 separato da virgola).
3. **`CLIENTE`**: `id_utente` (PK/FK→UTENTE), `tipologia_cliente` (ENUM NN), `ragione_sociale` (VARCHAR 100 NULL — **CHECK NOT NULL se `tipologia_cliente = 'azienda'`**), `cf_partita_iva` (VARCHAR 20 UQ NN), `indirizzo_fiscale` (120 NN), `cap` (10 NN), `citta` (60 NN), `provincia` (CHAR 2 NULL), `nazione` (50 NN), `codice_sdi_pec` (60 NULL).
4. **`SERVIZIO`**: `id_servizio` (PK), `nome_servizio` (80 NN), `descrizione` (TEXT NULL), `categoria` (ENUM NN), `unita_tariffaria` (ENUM NN), `tariffa_base` (DECIMAL 8,2 NN EUR), `attivo` (BOOLEAN NN), `id_mediatrice` (FK→MEDIATRICE NN).
5. **`DISPONIBILITA`**: `id_disponibilita` (PK), `data_inizio` (DATETIME NN), `data_fine` (DATETIME NN), `stato_slot` (ENUM NN), `id_mediatrice` (FK→MEDIATRICE NN).
6. **`INCARICO`**: `id_incarico` (PK), `titolo` (120 NN), `note_richiesta` (TEXT NULL), `lingua_sorgente` (VARCHAR 10 NN, BCP-47), `lingua_destinazione` (VARCHAR 10 NULL — **obbligatoria per `TRADUZIONE_ASINCRONA`**), `data_creazione` (DATETIME NN), `attivo` (BOOLEAN NN), `id_cliente` (FK→CLIENTE NN), `id_servizio` (FK→SERVIZIO NN).
7. **`PRENOTAZIONE_SINCRONA`**: `id_incarico` (PK/FK→INCARICO), `data_ora_inizio` (DATETIME NN, snapshot immutabile), `durata_minuti` (SMALLINT NN, snapshot immutabile), `provider_video` (ENUM NN), `url_meeting` (VARCHAR 255 NULL), `id_meeting_esterno` (VARCHAR 100 NULL), `stato_prenotazione` (ENUM NN), `id_disponibilita` (FK→DISPONIBILITA NN).
8. **`TRADUZIONE_ASINCRONA`**: `id_incarico` (PK/FK→INCARICO), `unita_misura` (ENUM NN, snapshot), `quantita_metrica` (INT NN), `scadenza_consegna` (DATETIME NN), `stato_workflow` (ENUM NN).
9. **`DOCUMENTO`**: `id_documento` (PK), `nome_file` (150 NN), `tipo_ruolo` (ENUM NN), `caricato_da` (ENUM NN), `percorso_storage` (255 NN), `algoritmo_cifratura` (20 NN, `AES-256-GCM`), `hash_sha256` (CHAR 64 NN), `dimensione_byte` (BIGINT NN), `data_upload` (DATETIME NN), `id_incarico` (FK→INCARICO NN).
10. **`ACCORDO_NDA`**: `id_nda` (PK), `hash_doc_firmato` (CHAR 64 NULL), `timestamp_firma_cliente` (DATETIME NULL), `ip_firmatario_cliente` (VARCHAR 45 NULL), `timestamp_controfirma_mediatrice` (DATETIME NULL), `percorso_pdf_nda` (255 NN), `stato_firma` (ENUM NN), `id_incarico` (FK→INCARICO UQ NN).
11. **`PREVENTIVO`**: `id_preventivo` (PK), `numero_preventivo` (VARCHAR 30 UQ NN), `importo_netto` (DECIMAL 10,2 NN), `aliquota_iva` (DECIMAL 4,2 NN), `importo_totale` (DECIMAL 10,2 NN), `data_emissione` (DATE NN), `data_validita` (DATE NN), `stato_approvazione` (ENUM NN), `id_incarico` (FK→INCARICO NN).
12. **`TRANSAZIONE_PAGAMENTO`**: `id_transazione` (PK), `importo` (DECIMAL 10,2 NN), `valuta` (CHAR 3 NN, ISO 4217), `metodo_pagamento` (30 NN), `id_gateway_esterno` (VARCHAR 100 UQ NULL), `stato_transazione` (ENUM NN), `codice_ricevuta` (80 NULL), `data_transazione` (DATETIME NN), `id_preventivo` (FK→PREVENTIVO NN).
13. **`FATTURA`**: `id_fattura` (PK), `numero_fattura` (VARCHAR 30 UQ NN), `data_emissione` (DATE NN), `imponibile` (DECIMAL 10,2 NN), `importo_iva` (DECIMAL 10,2 NN), `importo_totale` (DECIMAL 10,2 NN), `stato_fattura` (ENUM NN), `percorso_pdf_fattura` (255 NN), `id_transazione` (FK→TRANSAZIONE_PAGAMENTO UQ NN).
14. **`NOTIFICA`**: `id_notifica` (PK), `tipo_evento` (50 NN), `destinatario_email` (120 NN), `oggetto` (150 NN), `stato_invio` (ENUM NN), `data_invio` (DATETIME NN), `id_utente` (FK→UTENTE NN), `id_incarico` (FK→INCARICO NULL).

### I 15 Domini ENUM (valori esatti)
- `tipologia_cliente`: `'privato' | 'azienda'`
- `categoria`: `'sincrono' | 'asincrono'`
- `unita_tariffaria`: `'ora' | 'sessione' | 'parola' | 'cartella'`
- `stato_slot`: `'libero' | 'prenotato' | 'bloccato'`
- `provider_video`: `'google_meet' | 'zoom'`
- `stato_prenotazione`: `'in_attesa' | 'confermata' | 'completata' | 'annullata'`
- `unita_misura`: `'parola' | 'cartella'`
- `stato_workflow`: `'da_prendere_in_carico' | 'in_traduzione' | 'in_revisione' | 'consegnato' | 'annullato'`
- `tipo_ruolo`: `'sorgente' | 'tradotto' | 'bozza' | 'allegato'`
- `caricato_da`: `'cliente' | 'mediatrice'`
- `stato_firma`: `'in_attesa_cliente' | 'firmato_cliente' | 'controfirmato'`
- `stato_approvazione`: `'bozza' | 'inviato' | 'approvato' | 'rifiutato' | 'scaduto' | 'annullato'`
- `stato_transazione`: `'iniziata' | 'completata' | 'fallita' | 'rimborsata'`
- `stato_fattura`: `'emessa' | 'stornata'`
- `stato_invio`: `'in_coda' | 'inviata' | 'fallita'`

### Vincoli di Integrità e Seeding (`t = 0`)
- Vincolo `CHECK` MySQL 8.4 in migrazione SQL custom: `ragione_sociale IS NOT NULL` quando `tipologia_cliente = 'azienda'`.
- Validazione Zod / vincolo applicativo (e/o trigger): `lingua_destinazione IS NOT NULL` per `TRADUZIONE_ASINCRONA`; coerenza tra `SERVIZIO.categoria` e sottoclasse di `INCARICO`; al più una prenotazione attiva per slot `DISPONIBILITA`.
- `prisma/seed.ts` deve popolare esattamente **30 record** iniziali: 1 `UTENTE` + 1 `MEDIATRICE`, 8 `SERVIZIO` a catalogo, 20 slot liberi in `DISPONIBILITA`.

---

## 5. Sicurezza, Visibilità (RBAC/RLS) e Rotte

### Regole di Accesso per Stakeholder
- **Visitatore Non Autenticato**: sola lettura su profilo pubblico Mediatrice (`MEDIATRICE` + soli nome/recapiti pubblici `UTENTE`), `SERVIZIO` (`attivo = true`), `DISPONIBILITA` (`stato_slot = 'libero'`). Creazione atomica `UTENTE + CLIENTE` alla registrazione. Qualsiasi rotta protetta reindirizza al login.
- **Cliente Registrato (RLS obbligatoria via `scopedPrisma(session)`)**:
  - Filtro diretto: `INCARICO.id_cliente = session.userId`, `NOTIFICA.id_utente = session.userId`, `UTENTE/CLIENTE` solo propria tupla (più profilo pubblico Mediatrice in vetrina).
  - Filtro transitivo via `JOIN` su `INCARICO`: `PRENOTAZIONE_SINCRONA`, `TRADUZIONE_ASINCRONA`, `DOCUMENTO`, `ACCORDO_NDA`, `PREVENTIVO`, `TRANSAZIONE_PAGAMENTO`, `FATTURA`.
  - **Mai** `DP` (Delete Fisica). Nessun `U` diretto su `DISPONIBILITA` (aggiornata solo server-side). Nessun accesso a elenco clienti.
  - Operazioni ristrette: `U*` su `INCARICO.note_richiesta` solo in `da_prendere_in_carico`; `U*/DL*` su `PRENOTAZIONE_SINCRONA` (e `DL*` su `INCARICO` sincrono) solo entro i termini; `U*` su `ACCORDO_NDA` solo firma digitale; `U*` su `PREVENTIVO` solo accetta/rifiuta; `C*` su `TRANSAZIONE_PAGAMENTO` solo avvio checkout.
  - Tentativi cross-tenant devono rispondere **HTTP 403/404** senza leakage di metadati o file.
- **Mediatrice Linguistica (Admin)**:
  - Visibilità `ALL` su CRM clienti, listino, agenda, incarichi (incluso inserimento manuale), documenti, NDA, preventivi, fatture, notifiche (incluso invio solleciti manuali).
  - **Divieti non negoziabili**:
    - Vietata auto-disattivazione (`DL`) del proprio account `UTENTE` (HTTP 403/409).
    - `DP` su `DISPONIBILITA` consentita **solo** se `stato_slot = 'libero'` (altrimenti HTTP 403/409).
    - `DP` su `DOCUMENTO` consentita **solo** se `tipo_ruolo = 'bozza'` (bloccata su `sorgente`/`tradotto`).
    - `ACCORDO_NDA`: **nessuna** `DL`/`DP`, nessuna modifica post-firma/controfirma.
    - `TRANSAZIONE_PAGAMENTO`: **sola lettura (`R`, `S`)** — nessun `UPDATE`/`DELETE` (HTTP 403/405).
    - `FATTURA`: **nessuna `DP`** — solo storno contabile (`U*`: `stato_fattura = 'stornata'`).

### Mappa Rotte App Router
- **Pubbliche**: `/`, `/chi-sono`, `/servizi`, `/servizi/[id]`, `/calendario`, `/auth/login`, `/auth/registrazione`, `/auth/reset-password`.
- **Cliente (`/cliente/*`)**: `/cliente/dashboard`, `/cliente/profilo`, `/cliente/booking`, `/cliente/incarichi`, `/cliente/incarichi/[id]`, `/cliente/prenotazioni`, `/cliente/traduzioni`, `/cliente/documenti`, `/cliente/nda`, `/cliente/preventivi`, `/cliente/pagamenti`, `/cliente/fatture`, `/cliente/notifiche`.
- **Admin (`/admin/*`)**: `/admin/dashboard`, `/admin/profilo`, `/admin/clienti`, `/admin/clienti/[id]`, `/admin/listino`, `/admin/agenda`, `/admin/incarichi`, `/admin/incarichi/[id]`, `/admin/sessioni`, `/admin/traduzioni`, `/admin/documenti`, `/admin/nda`, `/admin/preventivi`, `/admin/incassi`, `/admin/fatture`, `/admin/notifiche`.

Ogni entità implementa gli oggetti canonici di interfaccia **VE** (Vista Elenco con filtro/ricerca/ordinamento), **VD** (Vista Dettaglio) e **VMD** (Vista Master-Detail, in particolare Scheda Cliente + Storico Incarichi e Dettaglio Incarico con Documenti, NDA, Preventivi, Pagamenti e Fattura).

---

## 6. Flussi Critici di Dominio (Regole Implementative)

1. **Booking Sincrono Atomico (F1 + F5)**:
   - Transazione ACID MySQL con `SELECT ... FOR UPDATE` su `DISPONIBILITA` (`stato_slot = 'libero'`). Richiesta concorrente sullo stesso slot → **HTTP 409**.
   - Crea `INCARICO` + `PRENOTAZIONE_SINCRONA` (`stato_prenotazione = 'in_attesa'`, snapshot `data_ora_inizio`/`durata_minuti`), imposta `DISPONIBILITA.stato_slot = 'prenotato'`, auto-genera `PREVENTIVO` in EUR da `SERVIZIO.tariffa_base`.
   - A pagamento confermato via webhook HMAC: adapter video crea stanza (retry esponenziale), salva `url_meeting` e `id_meeting_esterno`, porta `stato_prenotazione = 'confermata'`, emette `FATTURA` PDF e invia `NOTIFICA`.
   - Annullamento entro i termini: `INCARICO.attivo = false`, `stato_prenotazione = 'annullata'`, slot torna `'libero'`, eventuale rimborso tracciato via webhook (`stato_transazione = 'rimborsata'`). Oltre i termini → operazione negata.
2. **Workflow Traduzioni Asincrone (F2)**:
   - Transizioni valide: `da_prendere_in_carico → in_traduzione → in_revisione → consegnato`, oppure `→ annullato` (con `INCARICO.attivo = false`). Transizioni illegali → **HTTP 422**.
   - Modifica `note_richiesta` del Cliente consentita solo in `da_prendere_in_carico`; dopo la presa in carico → **HTTP 403**.
   - Ogni cambio stato accoda una `NOTIFICA`; job schedulato giornaliero per promemoria `scadenza_consegna`.
3. **Documenti Cifrati e NDA (F3)**:
   - Validazione MIME, estensione e dimensione massima. Cifratura streaming **AES-256-GCM** prima del salvataggio su MinIO S3, registrazione `hash_sha256` (`CHAR(64)`).
   - Download sempre mediato da API (nessun URL pubblico S3): verifica RLS, decifratura streaming e controllo integrità `SHA-256`.
   - NDA: generazione PDF Admin (`in_attesa_cliente`) → firma Cliente con `hash_doc_firmato`, `timestamp_firma_cliente`, `ip_firmatario_cliente` (`firmato_cliente`) → controfirma Admin con `timestamp_controfirma_mediatrice` (`controfirmato`). Immutabile post-firma.
4. **Preventivi, Pagamenti Idempotenti e Fatture PDF (F4)**:
   - Importi in EUR (`importo_netto`, `aliquota_iva`, `importo_totale`) persistiti per immutabilità fiscale. Admin può annullare (`DL`) solo preventivi non ancora saldati.
   - Checkout ospitato/simulato (zero dati carta sui server). `/api/webhooks/payment` verifica firma **HMAC** e idempotenza tramite `UNIQUE(id_gateway_esterno)` (webhook duplicato ignorato senza doppia fattura).
   - Pagamento fallito registra `'fallita'` consentendo nuovo tentativo durante l'hold; a scadenza/fallimento definitivo rilascio dello slot sincrono.
   - Esito `'completata'` → emissione automatica `FATTURA` PDF con numerazione progressiva univoca e dati fiscali `CLIENTE`.
5. **CRM e KPI Analytics (F6)**:
   - Query SQL aggregate con filtri temporali su `CLIENTE` (città, provincia, nazione, tipologia), `INCARICO` (coppie BCP-47), `SERVIZIO` e `FATTURA` (`SUM(importo_totale)` filtrato su `stato_fattura = 'emessa'`, **escludendo `'stornata'`**).

---

## 7. Sicurezza (OWASP Top 10), GDPR e Accessibilità (WCAG 2.1 AA)

- **Auth & Sessioni**: password solo `bcrypt` (cost 12, 60 char); cookie di sessione `HttpOnly`, `Secure`, `SameSite=Lax`; verifica header `Origin` sulle Server Actions; rate limiting su `/api/auth/*` (login e reset password).
- **Input & Query**: validazione **Zod** su ogni endpoint/action prima dell'accesso al DB; query esclusivamente parametrizzate via Prisma ORM.
- **GDPR**: minimizzazione dati; `UTENTE.attivo = false` per disattivazione account preservando integrità decennale di `FATTURA`/`TRANSAZIONE_PAGAMENTO` e valore probatorio di `ACCORDO_NDA`.
- **Accessibilità**: layout semantico HTML5 (`<header>`, `<nav>`, `<main>`, `<section>`, `<footer>`), attributi ARIA su modali e calendario, navigazione completa da tastiera, label esplicite, contrasto ≥ 4,5:1, responsive mobile-first (Chrome/Edge/Firefox ≥ 120, Safari ≥ 17).

---

## 8. Variabili d'Ambiente (`.env`)

Mantenere `.env.example` pronto per l'avvio locale con Docker Compose (MinIO, MySQL, Mailpit, adapter mock):
- App & Sicurezza: `DATABASE_URL`, `AUTH_SECRET`, `AES_256_MASTER_KEY` (32 byte = 64 caratteri hex), `NEXT_PUBLIC_APP_URL`
- MySQL: `MYSQL_ROOT_PASSWORD`, `MYSQL_DATABASE`, `MYSQL_USER`, `MYSQL_PASSWORD`
- Object Storage (MinIO locale): `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`
- Nginx: `SSL_CERT_PATH`, `SSL_KEY_PATH`, `APP_UPSTREAM=app:3000`
- Integrazioni (mock/locale di default): `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `VIDEO_API_*`, `SENDGRID_API_KEY` (o `SMTP_HOST`/`SMTP_PORT` verso Mailpit locale)

---

## 9. Testing e Criteri di Accettazione

Ogni modifica significativa deve mantenere conformi i **16 casi di test** (`TC-01`–`TC-16`) della Sezione 7:
- **Unit (Vitest)**: copertura ≥ **80%** sui moduli critici (calcolo preventivi/IVA, state machine workflow, AES-256-GCM + SHA-256, validatori Zod).
- **Integration/API (Vitest + Supertest su MySQL di test)**: concorrenza booking (`TC-03`), webhook HMAC/idempotenza/fallimento (`TC-04`, `TC-05`), annullo/rimborso (`TC-06`), workflow & note (`TC-07`, `TC-08`), cifratura/DP bozze (`TC-09`), NDA probatorio (`TC-10`), preventivi & integrità contabile (`TC-11`, `TC-12`), RLS cross-tenant (`TC-13`), regole Admin (`TC-14`), KPI escludendo storni (`TC-15`).
- **E2E (Playwright)**: percorsi Visitatore, Cliente e Admin su Chromium, Firefox e WebKit (`TC-01`, `TC-02`, `TC-16`).
- **Criterio di rilascio**: 100% di successo sui test di sicurezza RLS e integrità contabile (`TC-03`, `TC-05`, `TC-09`, `TC-10`, `TC-12`, `TC-13`, `TC-14`), zero difetti critici/alti aperti.

---

## 10. Minimalismo, Leggibilità e Manutenibilità Manuale (Obiettivo Esame)

La codebase deve restare il più possibile **minimale, piatta e facile da comprendere e modificare a mano** in vista della discussione e delle modifiche in sede d'esame, senza mai sacrificare sicurezza, vincoli del database o copertura funzionale (`F1–F6`, `TC-01–TC-16`):

- **Zero over-engineering**: niente pattern astratti superflui (Factory, Repository multi-strato, Event Bus, Redux/Zustand o wrapper inutili). Ogni endpoint API segue un flusso lineare esplicito (`parse Zod → auth/RLS → Prisma → JSON`).
- **Pagine e componenti essenziali**: pochissimi componenti condivisi in `src/components/` (`AppShell`, `StatusBadge`, `SimpleTable`, `IncaricoVmd`); pagine React snelle e autoesplicative basate su `fetch`, `useState`/`useEffect` o Server Components diretti e classi Tailwind CSS 4 pulite.
- **Nomenclatura trasparente**: i nomi di file, rotte e campi rispecchiano direttamente le 14 entità della documentazione così da potersi orientare a colpo d'occhio.
- **Commenti mirati**: commentare solo le regole critiche non ovvie (lock `FOR UPDATE`, RLS `scopedPrisma`, AES-256-GCM/SHA-256, idempotenza webhook, storno fatture, state machine workflow).
