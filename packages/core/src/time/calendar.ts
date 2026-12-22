/**
 * Calendar maths on `YYYY-MM-DD` text: the length of a month, a due day clamped to it, and the
 * first day of a week. One copy, because each of these had grown a dozen and the ones that forget
 * to clamp are how a bill on the 31st lands in the wrong month.
 *
 * Everything runs on the UTC calendar, so no device time zone can move a day. Callers pass a real
 * calendar date; validating typed or imported text is the parser's job.
 */

const DAY_MS = 86_400_000;
const pad = (n: number): string => String(n).padStart(2, '0');

/** Days in month `month` (1-12) of `year`, leap years handled. */
export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** `day` of a month as `YYYY-MM-DD`; a day past the month's end lands on its last day. */
export function clampedDate(year: number, month: number, day: number): string {
  return `${year}-${pad(month)}-${pad(Math.min(day, daysInMonth(year, month)))}`;
}

/** The first date on or after `today` that falls on `day` of a month, clamped to short months. */
export function nextDateOnDay(today: string, day: number): string {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const here = clampedDate(year, month, day);
  if (here >= today) return here;
  return month === 12 ? clampedDate(year + 1, 1, day) : clampedDate(year, month + 1, day);
}

/** The next time a month and day come round, today included. 29 Feb is 28 Feb in other years. */
export function nextAnnualDate(today: string, month: number, day: number): string {
  const year = Number(today.slice(0, 4));
  const here = clampedDate(year, month, day);
  return here >= today ? here : clampedDate(year + 1, month, day);
}

/** A weekday as `Date.getUTCDay` counts it: 0 = Sunday … 6 = Saturday. */
export function weekdayOf(date: string): number {
  return new Date(utc(date)).getUTCDay();
}

/** The first day of the week `date` falls in. Weeks open on `weekStart` (0 = Sunday), Monday by default. */
export function startOfWeek(date: string, weekStart = 1): string {
  const back = (weekdayOf(date) - weekStart + 7) % 7;
  return new Date(utc(date) - back * DAY_MS).toISOString().slice(0, 10);
}

function utc(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y!, m! - 1, d!);
}
