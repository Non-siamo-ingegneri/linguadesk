-- CreateTable
CREATE TABLE `UTENTE` (
    `id_utente` INTEGER NOT NULL AUTO_INCREMENT,
    `email` VARCHAR(120) NOT NULL,
    `password_hash` CHAR(60) NOT NULL,
    `nome` VARCHAR(50) NOT NULL,
    `cognome` VARCHAR(50) NOT NULL,
    `telefono` VARCHAR(25) NULL,
    `data_registrazione` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `attivo` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `UTENTE_email_key`(`email`),
    PRIMARY KEY (`id_utente`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `MEDIATRICE` (
    `id_utente` INTEGER NOT NULL,
    `partita_iva` CHAR(11) NOT NULL,
    `bio_professionale` TEXT NULL,
    `lingue_lavoro` VARCHAR(120) NOT NULL,

    UNIQUE INDEX `MEDIATRICE_partita_iva_key`(`partita_iva`),
    PRIMARY KEY (`id_utente`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CLIENTE` (
    `id_utente` INTEGER NOT NULL,
    `tipologia_cliente` ENUM('privato', 'azienda') NOT NULL,
    `ragione_sociale` VARCHAR(100) NULL,
    `cf_partita_iva` VARCHAR(20) NOT NULL,
    `indirizzo_fiscale` VARCHAR(120) NOT NULL,
    `cap` VARCHAR(10) NOT NULL,
    `citta` VARCHAR(60) NOT NULL,
    `provincia` CHAR(2) NULL,
    `nazione` VARCHAR(50) NOT NULL,
    `codice_sdi_pec` VARCHAR(60) NULL,

    UNIQUE INDEX `CLIENTE_cf_partita_iva_key`(`cf_partita_iva`),
    INDEX `CLIENTE_nazione_citta_idx`(`nazione`, `citta`),
    PRIMARY KEY (`id_utente`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SERVIZIO` (
    `id_servizio` INTEGER NOT NULL AUTO_INCREMENT,
    `nome_servizio` VARCHAR(80) NOT NULL,
    `descrizione` TEXT NULL,
    `categoria` ENUM('sincrono', 'asincrono') NOT NULL,
    `unita_tariffaria` ENUM('ora', 'sessione', 'parola', 'cartella') NOT NULL,
    `tariffa_base` DECIMAL(8, 2) NOT NULL,
    `attivo` BOOLEAN NOT NULL DEFAULT true,
    `id_mediatrice` INTEGER NOT NULL,

    INDEX `SERVIZIO_attivo_categoria_idx`(`attivo`, `categoria`),
    PRIMARY KEY (`id_servizio`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `DISPONIBILITA` (
    `id_disponibilita` INTEGER NOT NULL AUTO_INCREMENT,
    `data_inizio` DATETIME(0) NOT NULL,
    `data_fine` DATETIME(0) NOT NULL,
    `stato_slot` ENUM('libero', 'prenotato', 'bloccato') NOT NULL DEFAULT 'libero',
    `id_mediatrice` INTEGER NOT NULL,

    INDEX `DISPONIBILITA_stato_slot_data_inizio_idx`(`stato_slot`, `data_inizio`),
    PRIMARY KEY (`id_disponibilita`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `INCARICO` (
    `id_incarico` INTEGER NOT NULL AUTO_INCREMENT,
    `titolo` VARCHAR(120) NOT NULL,
    `note_richiesta` TEXT NULL,
    `lingua_sorgente` VARCHAR(10) NOT NULL,
    `lingua_destinazione` VARCHAR(10) NULL,
    `data_creazione` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `attivo` BOOLEAN NOT NULL DEFAULT true,
    `id_cliente` INTEGER NOT NULL,
    `id_servizio` INTEGER NOT NULL,

    INDEX `INCARICO_id_cliente_data_creazione_idx`(`id_cliente`, `data_creazione`),
    INDEX `INCARICO_lingua_sorgente_lingua_destinazione_idx`(`lingua_sorgente`, `lingua_destinazione`),
    PRIMARY KEY (`id_incarico`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PRENOTAZIONE_SINCRONA` (
    `id_incarico` INTEGER NOT NULL,
    `data_ora_inizio` DATETIME(0) NOT NULL,
    `durata_minuti` SMALLINT NOT NULL,
    `provider_video` ENUM('google_meet', 'zoom') NOT NULL,
    `url_meeting` VARCHAR(255) NULL,
    `id_meeting_esterno` VARCHAR(100) NULL,
    `stato_prenotazione` ENUM('in_attesa', 'confermata', 'completata', 'annullata') NOT NULL DEFAULT 'in_attesa',
    `id_disponibilita` INTEGER NOT NULL,

    INDEX `PRENOTAZIONE_SINCRONA_id_disponibilita_stato_prenotazione_idx`(`id_disponibilita`, `stato_prenotazione`),
    PRIMARY KEY (`id_incarico`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `TRADUZIONE_ASINCRONA` (
    `id_incarico` INTEGER NOT NULL,
    `unita_misura` ENUM('parola', 'cartella') NOT NULL,
    `quantita_metrica` INTEGER NOT NULL,
    `scadenza_consegna` DATETIME(0) NOT NULL,
    `stato_workflow` ENUM('da_prendere_in_carico', 'in_traduzione', 'in_revisione', 'consegnato', 'annullato') NOT NULL DEFAULT 'da_prendere_in_carico',

    INDEX `TRADUZIONE_ASINCRONA_stato_workflow_scadenza_consegna_idx`(`stato_workflow`, `scadenza_consegna`),
    PRIMARY KEY (`id_incarico`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `DOCUMENTO` (
    `id_documento` INTEGER NOT NULL AUTO_INCREMENT,
    `nome_file` VARCHAR(150) NOT NULL,
    `tipo_ruolo` ENUM('sorgente', 'tradotto', 'bozza', 'allegato') NOT NULL,
    `caricato_da` ENUM('cliente', 'mediatrice') NOT NULL,
    `percorso_storage` VARCHAR(255) NOT NULL,
    `algoritmo_cifratura` VARCHAR(20) NOT NULL DEFAULT 'AES-256-GCM',
    `hash_sha256` CHAR(64) NOT NULL,
    `dimensione_byte` BIGINT NOT NULL,
    `data_upload` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `id_incarico` INTEGER NOT NULL,

    INDEX `DOCUMENTO_id_incarico_tipo_ruolo_idx`(`id_incarico`, `tipo_ruolo`),
    PRIMARY KEY (`id_documento`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ACCORDO_NDA` (
    `id_nda` INTEGER NOT NULL AUTO_INCREMENT,
    `hash_doc_firmato` CHAR(64) NULL,
    `timestamp_firma_cliente` DATETIME(0) NULL,
    `ip_firmatario_cliente` VARCHAR(45) NULL,
    `timestamp_controfirma_mediatrice` DATETIME(0) NULL,
    `percorso_pdf_nda` VARCHAR(255) NOT NULL,
    `stato_firma` ENUM('in_attesa_cliente', 'firmato_cliente', 'controfirmato') NOT NULL DEFAULT 'in_attesa_cliente',
    `id_incarico` INTEGER NOT NULL,

    UNIQUE INDEX `ACCORDO_NDA_id_incarico_key`(`id_incarico`),
    PRIMARY KEY (`id_nda`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PREVENTIVO` (
    `id_preventivo` INTEGER NOT NULL AUTO_INCREMENT,
    `numero_preventivo` VARCHAR(30) NOT NULL,
    `importo_netto` DECIMAL(10, 2) NOT NULL,
    `aliquota_iva` DECIMAL(4, 2) NOT NULL,
    `importo_totale` DECIMAL(10, 2) NOT NULL,
    `data_emissione` DATE NOT NULL,
    `data_validita` DATE NOT NULL,
    `stato_approvazione` ENUM('bozza', 'inviato', 'approvato', 'rifiutato', 'scaduto', 'annullato') NOT NULL DEFAULT 'bozza',
    `id_incarico` INTEGER NOT NULL,

    UNIQUE INDEX `PREVENTIVO_numero_preventivo_key`(`numero_preventivo`),
    INDEX `PREVENTIVO_id_incarico_stato_approvazione_idx`(`id_incarico`, `stato_approvazione`),
    PRIMARY KEY (`id_preventivo`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `TRANSAZIONE_PAGAMENTO` (
    `id_transazione` INTEGER NOT NULL AUTO_INCREMENT,
    `importo` DECIMAL(10, 2) NOT NULL,
    `valuta` CHAR(3) NOT NULL DEFAULT 'EUR',
    `metodo_pagamento` VARCHAR(30) NOT NULL,
    `id_gateway_esterno` VARCHAR(100) NULL,
    `stato_transazione` ENUM('iniziata', 'completata', 'fallita', 'rimborsata') NOT NULL DEFAULT 'iniziata',
    `codice_ricevuta` VARCHAR(80) NULL,
    `data_transazione` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `id_preventivo` INTEGER NOT NULL,

    UNIQUE INDEX `TRANSAZIONE_PAGAMENTO_id_gateway_esterno_key`(`id_gateway_esterno`),
    INDEX `TRANSAZIONE_PAGAMENTO_id_preventivo_stato_transazione_idx`(`id_preventivo`, `stato_transazione`),
    PRIMARY KEY (`id_transazione`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `FATTURA` (
    `id_fattura` INTEGER NOT NULL AUTO_INCREMENT,
    `numero_fattura` VARCHAR(30) NOT NULL,
    `data_emissione` DATE NOT NULL,
    `imponibile` DECIMAL(10, 2) NOT NULL,
    `importo_iva` DECIMAL(10, 2) NOT NULL,
    `importo_totale` DECIMAL(10, 2) NOT NULL,
    `stato_fattura` ENUM('emessa', 'stornata') NOT NULL DEFAULT 'emessa',
    `percorso_pdf_fattura` VARCHAR(255) NOT NULL,
    `id_transazione` INTEGER NOT NULL,

    UNIQUE INDEX `FATTURA_numero_fattura_key`(`numero_fattura`),
    UNIQUE INDEX `FATTURA_id_transazione_key`(`id_transazione`),
    INDEX `FATTURA_data_emissione_stato_fattura_idx`(`data_emissione`, `stato_fattura`),
    PRIMARY KEY (`id_fattura`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `NOTIFICA` (
    `id_notifica` INTEGER NOT NULL AUTO_INCREMENT,
    `tipo_evento` VARCHAR(50) NOT NULL,
    `destinatario_email` VARCHAR(120) NOT NULL,
    `oggetto` VARCHAR(150) NOT NULL,
    `stato_invio` ENUM('in_coda', 'inviata', 'fallita') NOT NULL DEFAULT 'in_coda',
    `data_invio` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `id_utente` INTEGER NOT NULL,
    `id_incarico` INTEGER NULL,

    INDEX `NOTIFICA_id_utente_data_invio_idx`(`id_utente`, `data_invio`),
    PRIMARY KEY (`id_notifica`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `MEDIATRICE` ADD CONSTRAINT `MEDIATRICE_id_utente_fkey` FOREIGN KEY (`id_utente`) REFERENCES `UTENTE`(`id_utente`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CLIENTE` ADD CONSTRAINT `CLIENTE_id_utente_fkey` FOREIGN KEY (`id_utente`) REFERENCES `UTENTE`(`id_utente`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SERVIZIO` ADD CONSTRAINT `SERVIZIO_id_mediatrice_fkey` FOREIGN KEY (`id_mediatrice`) REFERENCES `MEDIATRICE`(`id_utente`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DISPONIBILITA` ADD CONSTRAINT `DISPONIBILITA_id_mediatrice_fkey` FOREIGN KEY (`id_mediatrice`) REFERENCES `MEDIATRICE`(`id_utente`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `INCARICO` ADD CONSTRAINT `INCARICO_id_cliente_fkey` FOREIGN KEY (`id_cliente`) REFERENCES `CLIENTE`(`id_utente`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `INCARICO` ADD CONSTRAINT `INCARICO_id_servizio_fkey` FOREIGN KEY (`id_servizio`) REFERENCES `SERVIZIO`(`id_servizio`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PRENOTAZIONE_SINCRONA` ADD CONSTRAINT `PRENOTAZIONE_SINCRONA_id_incarico_fkey` FOREIGN KEY (`id_incarico`) REFERENCES `INCARICO`(`id_incarico`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PRENOTAZIONE_SINCRONA` ADD CONSTRAINT `PRENOTAZIONE_SINCRONA_id_disponibilita_fkey` FOREIGN KEY (`id_disponibilita`) REFERENCES `DISPONIBILITA`(`id_disponibilita`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TRADUZIONE_ASINCRONA` ADD CONSTRAINT `TRADUZIONE_ASINCRONA_id_incarico_fkey` FOREIGN KEY (`id_incarico`) REFERENCES `INCARICO`(`id_incarico`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DOCUMENTO` ADD CONSTRAINT `DOCUMENTO_id_incarico_fkey` FOREIGN KEY (`id_incarico`) REFERENCES `INCARICO`(`id_incarico`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ACCORDO_NDA` ADD CONSTRAINT `ACCORDO_NDA_id_incarico_fkey` FOREIGN KEY (`id_incarico`) REFERENCES `INCARICO`(`id_incarico`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PREVENTIVO` ADD CONSTRAINT `PREVENTIVO_id_incarico_fkey` FOREIGN KEY (`id_incarico`) REFERENCES `INCARICO`(`id_incarico`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TRANSAZIONE_PAGAMENTO` ADD CONSTRAINT `TRANSAZIONE_PAGAMENTO_id_preventivo_fkey` FOREIGN KEY (`id_preventivo`) REFERENCES `PREVENTIVO`(`id_preventivo`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `FATTURA` ADD CONSTRAINT `FATTURA_id_transazione_fkey` FOREIGN KEY (`id_transazione`) REFERENCES `TRANSAZIONE_PAGAMENTO`(`id_transazione`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `NOTIFICA` ADD CONSTRAINT `NOTIFICA_id_utente_fkey` FOREIGN KEY (`id_utente`) REFERENCES `UTENTE`(`id_utente`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `NOTIFICA` ADD CONSTRAINT `NOTIFICA_id_incarico_fkey` FOREIGN KEY (`id_incarico`) REFERENCES `INCARICO`(`id_incarico`) ON DELETE SET NULL ON UPDATE CASCADE;

-- Custom MySQL 8.4 CHECK constraint (Sez. 3.2 & 6)
ALTER TABLE `CLIENTE` ADD CONSTRAINT `chk_cliente_ragione_sociale` CHECK (`tipologia_cliente` <> 'azienda' OR (`ragione_sociale` IS NOT NULL AND TRIM(`ragione_sociale`) <> ''));
