import type { Prisma } from '@prisma/client';

export interface QuoteCalculation {
  importo_netto: number;
  aliquota_iva: number;
  importo_iva: number;
  importo_totale: number;
}

export function roundEur(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function calculateQuoteFromUnit(
  unitRate: number,
  quantity: number,
  vatRate = 22
): QuoteCalculation {
  const netto = roundEur(unitRate * quantity);
  return calculateQuoteFromNet(netto, vatRate);
}

export function calculateQuoteFromNet(
  netAmount: number,
  vatRate = 22
): QuoteCalculation {
  const importo_netto = roundEur(netAmount);
  const aliquota_iva = roundEur(vatRate);
  const importo_iva = roundEur((importo_netto * aliquota_iva) / 100);
  const importo_totale = roundEur(importo_netto + importo_iva);
  return {
    importo_netto,
    aliquota_iva,
    importo_iva,
    importo_totale,
  };
}

export function formatSequentialCode(prefix: string, year: number, seq: number): string {
  return `${prefix}-${year}-${String(seq).padStart(4, '0')}`;
}

/**
 * Genera numerazione progressiva annua atomica (PREV-YYYY-NNNN / FAT-YYYY-NNNN).
 * Serializza sulla riga MEDIATRICE (FOR UPDATE, rilasciato automaticamente a commit/rollback)
 * anche a tabella vuota (primo documento dell'anno) e calcola il massimo numerico intero.
 */
export async function nextSequentialCode(
  tx: Prisma.TransactionClient,
  prefix: 'PREV' | 'FAT',
  year = new Date().getUTCFullYear()
): Promise<string> {
  await tx.$queryRaw`
    SELECT id_utente FROM MEDIATRICE ORDER BY id_utente ASC LIMIT 1 FOR UPDATE
  `;

  const pattern = `${prefix}-${year}-%`;
  const rows =
    prefix === 'PREV'
      ? await tx.$queryRaw<Array<{ max_seq: bigint | number | string | null }>>`
          SELECT MAX(CAST(SUBSTRING_INDEX(numero_preventivo, '-', -1) AS UNSIGNED)) AS max_seq
          FROM PREVENTIVO
          WHERE numero_preventivo LIKE ${pattern}
        `
      : await tx.$queryRaw<Array<{ max_seq: bigint | number | string | null }>>`
          SELECT MAX(CAST(SUBSTRING_INDEX(numero_fattura, '-', -1) AS UNSIGNED)) AS max_seq
          FROM FATTURA
          WHERE numero_fattura LIKE ${pattern}
        `;

  const lastSeq = Number(rows[0]?.max_seq ?? 0);
  return formatSequentialCode(prefix, year, (Number.isFinite(lastSeq) ? lastSeq : 0) + 1);
}
