import { HttpError } from './auth.ts';

/** True for a real calendar day written YYYY-MM-DD (2026-02-30 is not). */
export function isRealDay(value: unknown): boolean {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Friendly refusals for what the database would otherwise reject with a raw constraint error. */
export function checkCompanyEntry(
  entryKind: string,
  data: Record<string, unknown>,
  creating: boolean,
): void {
  if (data.occurredOn != null && !isRealDay(data.occurredOn)) {
    throw new HttpError(400, 'INVALID_DATE', 'That date does not exist. Pick a real date.');
  }
  // Zero is only meaningful for rate-based claims, wages and pool adjustments (see company_entries_amount_v4).
  const rateBased = data.calcMode === 'days_rate' || data.calcMode === 'distance_rate';
  if (
    creating &&
    data.amount != null &&
    BigInt(String(data.amount)) === 0n &&
    !rateBased &&
    entryKind !== 'wage_payment' &&
    entryKind !== 'pool_adjustment'
  ) {
    throw new HttpError(400, 'INVALID_AMOUNT', 'Amount must be more than zero.');
  }
}
