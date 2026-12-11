/**
 * Calendar days as keys: 'YYYY-MM-DD' in the phone's own time zone.
 *
 * A key is for storage and comparison, never for reading (that is `format.ts`).
 * It is built from the local date parts, not `toISOString`, which gives the UTC
 * day: at 01:00 in Chennai that is still yesterday. Pure, no imports.
 */

const pad = (n: number): string => String(n).padStart(2, '0');

/** The local calendar day of an instant (epoch ms or a Date). */
export function localDayKey(when: number | Date): string {
  const d = typeof when === 'number' ? new Date(when) : when;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** `day` moved by `n` calendar days (negative goes back). Counted at UTC, so no DST hour shifts it. */
export function addDaysToDay(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const moved = new Date(Date.UTC(y!, m! - 1, d! + n));
  return `${moved.getUTCFullYear()}-${pad(moved.getUTCMonth() + 1)}-${pad(moved.getUTCDate())}`;
}

/** Whether `s` is a real 'YYYY-MM-DD' day. */
export function isDayKey(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return addDaysToDay(s, 0) === s;
}
