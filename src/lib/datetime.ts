/**
 * Conversione sicura tra ISO UTC (API/DB) e valore locale per <input type="datetime-local">.
 */
export function toLocalDateTimeInput(input: Date | string): string {
  const d = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return '';
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function localDateTimeToIso(localValue: string): string {
  return new Date(localValue).toISOString();
}
