# LinguaDesk

**LinguaDesk** è un'applicazione web gestionale **single-tenant** progettata per una **Mediatrice Linguistica** freelance (unico Admin), che copre l'intero ciclo di erogazione dei servizi linguistici: dalla vetrina pubblica e prenotazione di sessioni live fino al workflow di traduzione asincrona, gestione documentale cifrata, firma NDA, preventivazione, pagamenti, fatturazione PDF e analisi CRM.

---

## Funzionalità Principali (F1–F6)

- **F1 — Vetrina Pubblica e Booking Sincrono**
  - Profilo pubblico della mediatrice, catalogo servizi attivi e calendario degli slot disponibili.
  - Prenotazione atomica di sessioni live (interpretariato / consulenze) con lock pessimistico MySQL (`SELECT ... FOR UPDATE`), preventivo automatico da listino e rilascio del link meeting alla conferma del pagamento.
- **F2 — Workflow Traduzioni Asincrone**
  - Richiesta e gestione di traduzioni testuali con macchina a stati controllata (`da_prendere_in_carico` → `in_traduzione` → `in_revisione` → `consegnato` / `annullato`), monitoraggio scadenze e notifiche automatiche.
- **F3 — Gestione Documentale Cifrata e NDA**
  - Upload e download mediati da API con cifratura streaming **AES-256-GCM** e verifica di integrità **SHA-256** su Object Storage privato **MinIO (S3)** (nessun file in chiaro né BLOB nel DB).
  - Flusso probatorio **NDA** con generazione PDF da parte dell'Admin, firma digitale del Cliente (hash, timestamp, IP) e controfirma della Mediatrice.
- **F4 — Preventivazione, Pagamenti e Fatturazione PDF**
  - Preventivi dinamici (`parola`/`cartella`) per traduzioni e automatici (`ora`/`sessione`) per prenotazioni, con calcolo EUR/IVA.
  - Checkout simulato locale con webhook firmato **HMAC** e idempotente (`UNIQUE(id_gateway_esterno)`).
  - Emissione automatica di fatture PDF fiscali con numerazione progressiva e supporto allo storno contabile.
- **F5 — Integrazione Videoconferenze**
  - Adapter disaccoppiato (mock locale di default, predisposto per Google Meet / Zoom) per la creazione automatica della stanza meeting alla conferma del pagamento.
- **F6 — CRM, Notifiche e Analytics**
  - Gestione anagrafiche clienti (privati e aziende), storico incarichi, log notifiche con invio solleciti manuali (ispezionabili via **Mailpit**).
  - Dashboard KPI su volumi, distribuzione geografica, coppie linguistiche BCP-47 e fatturato netto (escludendo fatture stornate).

---

## Stack Tecnologico e Architettura

L'applicazione segue un'architettura **Three-Tier 100% locale** eseguibile tramite Docker Compose senza dipendenze da servizi cloud esterni:

| Livello | Tecnologie |
| :--- | :--- |
| **Frontend (Tier 1)** | Next.js 15 (App Router), React 19, TypeScript 5, Tailwind CSS 4 |
| **Backend & Proxy (Tier 2 — DMZ)** | Node.js 22 LTS, Next.js Route Handlers, Zod, Prisma ORM 6, Nginx 1.27 (TLS 1.3) |
| **Data Layer (Tier 3 — Rete Privata)** | MySQL 8.4 LTS (InnoDB), MinIO (S3 API locale), Mailpit (SMTP/Webmail locale) |
| **Sicurezza** | Password `bcrypt` (cost 12), sessioni JWT in cookie `HttpOnly`, RBAC + RLS (`scopedPrisma`), AES-256-GCM + SHA-256 |
| **Testing** | Vitest (Unit & Integration/Supertest), Playwright (E2E) |

---

## Prerequisiti

- **Docker** e **Docker Compose v2** (consigliato per l'avvio completo o dei servizi infrastrutturali)
- **Node.js 22 LTS** e **npm** (necessari per lo sviluppo locale su host e per eseguire i test)

---

## Installazione e Avvio

### 1. Clona il repository e configura le variabili d'ambiente

```bash
git clone https://github.com/Non-siamo-ingegneri/linguadesk.git
cd linguadesk
```

Crea il file `.env` a partire dal template:

- **Linux / macOS:**
  ```bash
  cp .env.example .env
  ```
- **Windows (PowerShell):**
  ```powershell
  Copy-Item .env.example .env
  ```

---

### Opzione A — Avvio completo con Docker Compose (consigliato)

Avvia l'intero stack (Nginx HTTPS, Next.js App, MySQL 8.4, MinIO, Mailpit):

```bash
docker compose up -d --build
```

Per includere anche **phpMyAdmin** (su `http://127.0.0.1:8080`):

```bash
docker compose --profile dev up -d --build
```

Verifica lo stato di salute dell'app (connettività MySQL + MinIO):

- Web App (HTTPS locale con certificato self-signed): `https://localhost`
- Healthcheck: `https://localhost/api/health`

Per fermare i container:

```bash
docker compose down
```

---

### Opzione B — Sviluppo locale (Next.js su host + servizi in Docker)

1. Avvia solo i servizi infrastrutturali (MySQL, MinIO, Mailpit):
   ```bash
   docker compose up -d mysql minio mailpit
   ```

2. Installa le dipendenze Node.js:
   ```bash
   npm install
   ```

3. Genera il client Prisma, applica le migrazioni e popola il database con il seed iniziale (1 Mediatrice, 8 servizi, 20 slot liberi):
   ```bash
   npm run db:generate
   npm run db:migrate
   npm run db:seed
   ```

4. Avvia il server di sviluppo:
   ```bash
   npm run dev
   ```

L'applicazione sarà raggiungibile su `http://localhost:3000`.

---

## Servizi Locali e Credenziali di Default

### Servizi esposti in sviluppo (`docker-compose.override.yml`)

| Servizio | URL / Porta | Note |
| :--- | :--- | :--- |
| **App (Docker / Nginx)** | `https://localhost` | Reverse proxy TLS 1.3 |
| **App (Dev su host)** | `http://localhost:3000` | Avviata con `npm run dev` |
| **Mailpit (Webmail)** | `http://127.0.0.1:8025` | Intercetta tutte le email inviate dall'app |
| **MinIO Console** | `http://127.0.0.1:9001` | User/Pass da `.env` (`linguadesk_minio` / `linguadesk_minio_secret_2026`) |
| **phpMyAdmin** | `http://127.0.0.1:8080` | Solo con `--profile dev` |

### Account Admin (Mediatrice) da Seed

- **Email:** `elena.rossi@linguadesk.it`
- **Password:** `AdminLinguaDesk2026!`

I clienti possono registrarsi autonomamente da `/auth/registrazione`.

---

## Test e Verifica

```bash
# Typecheck TypeScript e Lint
npm run typecheck
npm run lint

# Test Unitari (Vitest) + Coverage
npm run test:unit
npm run test:coverage

# Test di Integrazione / API (richiede MySQL e MinIO attivi)
npm run test:integration

# Test End-to-End (Playwright)
npm run test:e2e
```

---

## Struttura del Repository

```text
├── src/
│   ├── app/
│   │   ├── (public)/        # Vetrina pubblica, catalogo servizi, calendario, auth
│   │   ├── cliente/         # Area riservata Cliente
│   │   ├── admin/           # Console amministrativa Mediatrice
│   │   └── api/             # Route Handlers REST tipizzati con Zod
│   ├── components/          # Componenti UI condivisi (AppShell, SimpleTable, IncaricoVmd, StatusBadge)
│   ├── lib/                 # Auth/RBAC/RLS, cifratura AES-256-GCM, billing/PDF, adapter mock
│   └── middleware.ts        # Guardie RBAC su /cliente/* e /admin/*
├── prisma/                  # Schema DB (14 tabelle, 15 ENUM), migrazioni SQL e seed.ts
├── nginx/                   # Configurazione reverse proxy Nginx TLS 1.3
├── tests/                   # Suite di test Unit, Integration (TC-01..TC-15) ed E2E
├── docker-compose.yml       # Orchestrazione Three-Tier (dmz_net + private_net)
└── DocumentazioneLinguaDesk_revisionato_copertina_25_definitivo.docx
```
