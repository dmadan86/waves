/** GSTIN checks, shared by expense claims (index.ts) and the company / vendor details card (details.ts). */

const GST_STATE_CODES = new Set([
  ...Array.from({ length: 38 }, (_, i) => String(i + 1).padStart(2, '0')),
  '97',
  '99',
]);
const GSTIN_SHAPE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const BASE36 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** Upper-cased, trimmed; the form stored. */
export function normaliseGstin(text: string): string {
  return text.trim().toUpperCase();
}

/**
 * Format and checksum of a GSTIN: 2-digit state, PAN, entity digit, `Z`, check
 * character. It does not prove the number is registered.
 */
export function validateGstin(text: string): boolean {
  const value = normaliseGstin(text);
  if (!GSTIN_SHAPE.test(value) || !GST_STATE_CODES.has(value.slice(0, 2))) return false;
  let sum = 0;
  for (let i = 0; i < 14; i += 1) {
    const product = BASE36.indexOf(value[i] ?? '') * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return value[14] === BASE36[(36 - (sum % 36)) % 36];
}
