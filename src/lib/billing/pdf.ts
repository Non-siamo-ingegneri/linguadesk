import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

function sanitizeWinAnsi(text: string): string {
  return text.replace(/[^\x20-\xFF]/g, '?');
}

export async function generateQuotePdf(params: {
  numeroPreventivo: string;
  dataEmissione: string;
  dataValidita: string;
  mediatriceNome: string;
  mediatricePiva: string;
  clienteNome: string;
  clienteCfPiva: string;
  incaricoTitolo: string;
  importoNetto: number;
  aliquotaIva: number;
  importoTotale: number;
}): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  let y = 780;
  const draw = (text: string, isBold = false, size = 11) => {
    page.drawText(sanitizeWinAnsi(text), {
      x: 50,
      y,
      size,
      font: isBold ? bold : font,
      color: rgb(0.06, 0.09, 0.16),
    });
    y -= size + 8;
  };

  draw('LINGUADESK — PREVENTIVO ECONOMICO', true, 16);
  y -= 6;
  draw(`Numero Preventivo: ${params.numeroPreventivo}`, true);
  draw(`Data Emissione: ${params.dataEmissione}   |   Valido fino al: ${params.dataValidita}`);
  y -= 10;
  draw(`Prestatore: ${params.mediatriceNome} (P.IVA ${params.mediatricePiva})`);
  draw(`Cliente: ${params.clienteNome} (CF/P.IVA ${params.clienteCfPiva})`);
  y -= 10;
  draw(`Oggetto Incarico: ${params.incaricoTitolo}`, true);
  y -= 10;
  draw(`Imponibile Netto: EUR ${params.importoNetto.toFixed(2)}`);
  draw(`IVA (${params.aliquotaIva.toFixed(2)}%): EUR ${(params.importoTotale - params.importoNetto).toFixed(2)}`);
  draw(`Totale Preventivo: EUR ${params.importoTotale.toFixed(2)}`, true, 13);

  const bytes = await doc.save();
  return Buffer.from(bytes);
}

export async function generateNdaPdf(params: {
  idIncarico: number;
  titoloIncarico: string;
  mediatriceNome: string;
  mediatricePiva: string;
  clienteNome: string;
  clienteCfPiva: string;
  statoFirma: string;
  timestampFirmaCliente?: string | null;
  ipFirmatarioCliente?: string | null;
  hashDocFirmato?: string | null;
  timestampControfirma?: string | null;
}): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  let y = 780;
  const draw = (text: string, isBold = false, size = 11) => {
    page.drawText(sanitizeWinAnsi(text), {
      x: 50,
      y,
      size,
      font: isBold ? bold : font,
      color: rgb(0.06, 0.09, 0.16),
    });
    y -= size + 8;
  };

  draw('ACCORDO DI NON DIVULGAZIONE (NDA) — LINGUADESK', true, 15);
  y -= 8;
  draw(`Riferimento Incarico #${params.idIncarico}: ${params.titoloIncarico}`, true);
  draw(`Stato Accordo: ${params.statoFirma}`);
  y -= 10;
  draw(`Parte Ricevente / Mediatrice: ${params.mediatriceNome} (P.IVA ${params.mediatricePiva})`);
  draw(`Parte Committente: ${params.clienteNome} (CF/P.IVA ${params.clienteCfPiva})`);
  y -= 12;
  draw('Clausole di Riservatezza:', true);
  draw('1. Tutti i documenti sorgente, glossari e materiali trasmessi tramite LinguaDesk');
  draw('   sono strettamente confidenziali e protetti da cifratura AES-256-GCM.');
  draw('2. La Mediatrice si impegna a non divulgare, copiare o cedere a terzi alcuna');
  draw('   informazione riservata acquisita nellambito dellincarico.');
  draw('3. Il presente accordo ha valore probatorio e resta conservato in forma immutabile.');
  y -= 16;
  draw('Tracciamento Firme Digitali:', true);
  draw(
    `Firma Cliente: ${
      params.timestampFirmaCliente
        ? `${params.timestampFirmaCliente} (IP: ${params.ipFirmatarioCliente ?? 'N/D'})`
        : 'In attesa di firma'
    }`
  );
  if (params.hashDocFirmato) {
    draw(`Impronta SHA-256: ${params.hashDocFirmato}`, false, 9);
  }
  draw(
    `Controfirma Mediatrice: ${
      params.timestampControfirma ? params.timestampControfirma : 'In attesa di controfirma'
    }`
  );

  const bytes = await doc.save();
  return Buffer.from(bytes);
}

export async function generateInvoicePdf(params: {
  numeroFattura: string;
  dataEmissione: string;
  mediatriceNome: string;
  mediatricePiva: string;
  clienteNome: string;
  clienteCfPiva: string;
  clienteIndirizzo: string;
  clienteCapCitta: string;
  clienteNazione: string;
  clienteSdiPec?: string | null;
  incaricoTitolo: string;
  imponibile: number;
  importoIva: number;
  importoTotale: number;
  statoFattura: string;
  codiceRicevuta?: string | null;
}): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  let y = 780;
  const draw = (text: string, isBold = false, size = 11) => {
    page.drawText(sanitizeWinAnsi(text), {
      x: 50,
      y,
      size,
      font: isBold ? bold : font,
      color: rgb(0.06, 0.09, 0.16),
    });
    y -= size + 8;
  };

  draw('LINGUADESK — FATTURA FISCALE', true, 16);
  y -= 6;
  draw(`Fattura N.: ${params.numeroFattura}   |   Stato: ${params.statoFattura.toUpperCase()}`, true);
  draw(`Data Emissione: ${params.dataEmissione}`);
  if (params.codiceRicevuta) {
    draw(`Riferimento Ricevuta Pagamento: ${params.codiceRicevuta}`);
  }
  y -= 10;
  draw('Dati Emittente:', true);
  draw(`${params.mediatriceNome} — P.IVA ${params.mediatricePiva}`);
  y -= 8;
  draw('Dati Committente:', true);
  draw(`${params.clienteNome} — CF/P.IVA ${params.clienteCfPiva}`);
  draw(`${params.clienteIndirizzo}, ${params.clienteCapCitta} (${params.clienteNazione})`);
  if (params.clienteSdiPec) {
    draw(`Codice SDI / PEC: ${params.clienteSdiPec}`);
  }
  y -= 10;
  draw(`Descrizione Prestazione: ${params.incaricoTitolo}`, true);
  y -= 8;
  draw(`Imponibile: EUR ${params.imponibile.toFixed(2)}`);
  draw(`IVA: EUR ${params.importoIva.toFixed(2)}`);
  draw(`Totale Documento: EUR ${params.importoTotale.toFixed(2)}`, true, 13);

  const bytes = await doc.save();
  return Buffer.from(bytes);
}
