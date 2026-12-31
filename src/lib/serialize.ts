/**
 * Converte ricorsivamente BigInt e Prisma.Decimal in tipi JSON-safe (number/string).
 */
export function serializeJson<T>(data: T): T {
  return JSON.parse(
    JSON.stringify(data, (_key, value) => {
      if (typeof value === 'bigint') {
        return Number(value);
      }
      if (
        value !== null &&
        typeof value === 'object' &&
        'toFixed' in value &&
        typeof (value as { toFixed: unknown }).toFixed === 'function' &&
        value.constructor?.name === 'Decimal'
      ) {
        return Number(value.toString());
      }
      return value;
    })
  ) as T;
}
