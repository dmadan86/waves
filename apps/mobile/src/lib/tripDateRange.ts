/**
 * Trip date range arithmetic, kept outside the component so the things a trip
 * depends on are testable without rendering React Native.
 *
 * These values land in `date` columns, not timestamp columns. Every conversion
 * therefore reads and writes the local calendar fields directly: a traveller in
 * Dubai picking 4 October must store `2026-10-04`, not whatever UTC thinks that
 * local evening is.
 */

import { dateTimeFormat } from '@/lib/dateTimeFormat';

export interface TripDateRangePatch {
  readonly start_date: string;
  readonly end_date: string;
  readonly time_zone: string;
}

/** Parsed as local noon rather than midnight, avoiding UTC/date-boundary drift. */
export function tripDateFromIso(iso: string | null): Date | null {
  if (!iso) return null;
  const [year, month, day] = iso.split('-').map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day, 12);
}

/** Serialize a local calendar day to the `YYYY-MM-DD` stored in date columns. */
export function tripDateToIso(value: Date): string {
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${value.getFullYear()}-${month}-${day}`;
}

/** Whole trip days, inclusive of both endpoints. */
export function inclusiveTripDays(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / 86_400_000) + 1;
}

/**
 * Build the saved patch from the two tapped dates. The order of taps does not
 * matter: the earlier day is always the stored start.
 */
export function tripDateRangePatch(a: Date, b: Date, timeZone: string): TripDateRangePatch {
  const [from, to] = a <= b ? [a, b] : [b, a];
  return {
    start_date: tripDateToIso(from),
    end_date: tripDateToIso(to),
    time_zone: timeZone,
  };
}

/**
 * Whether the first tap of a range should be saved at once, as a one-day trip,
 * rather than held as a draft until the end is tapped.
 *
 * Yes while the trip has no range, or only a single day: then the tap *is* the
 * trip's dates so far, and walking away before choosing an end must not throw
 * it away. No once a real range is stored: a first tap is then the start of
 * changing it, and leaving mid-change keeps the range that was there.
 */
export function savesFirstTap(startDate: string | null, endDate: string | null): boolean {
  return !startDate || !endDate || startDate === endDate;
}

/**
 * A compact "12–15 Dec" for the group header. Same month collapses to one
 * month name; across months it reads "28 Nov – 2 Dec"; across years the year is
 * added to both ends. A single day reads "12 Dec". Null when either end is
 * missing or unreadable.
 */
export function formatShortDateRange(
  startIso: string | null | undefined,
  endIso: string | null | undefined,
  locale: string,
): string | null {
  const start = tripDateFromIso(startIso ?? null);
  const end = tripDateFromIso(endIso ?? null);
  if (!start || !end) return null;
  const [from, to] = start <= end ? [start, end] : [end, start];
  const dayMonth = (d: Date): string =>
    dateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(d);
  if (from.getFullYear() !== to.getFullYear()) {
    const full = (d: Date): string =>
      dateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(d);
    return `${full(from)} – ${full(to)}`;
  }
  if (from.getMonth() !== to.getMonth()) return `${dayMonth(from)} – ${dayMonth(to)}`;
  if (from.getDate() === to.getDate()) return dayMonth(to);
  const day = dateTimeFormat(locale, { day: 'numeric' }).format(from);
  // Month-first locales (en-US) print "Oct 21" — the range is "Oct 21–23", not "21–Oct 23".
  if (!/^\d/.test(dayMonth(to))) {
    return `${dayMonth(from)}–${dateTimeFormat(locale, { day: 'numeric' }).format(to)}`;
  }
  return `${day}–${dayMonth(to)}`;
}
