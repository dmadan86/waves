/**
 * The Home period switch: Day | Week | Month | Year as plain ISO date ranges. Pure: no clock, no
 * Intl state beyond the formatters handed in, so ranges, steps and labels are testable.
 * Weeks begin on the caller's `weekStart` (0 = Sunday); the app passes the region's.
 */

import { startOfWeek } from '@waves/core';

import { addDays, daysInMonth } from '@/lib/calm/weekPace';
import { dateTimeFormat } from '@/lib/dateTimeFormat';

export type PeriodKind = 'day' | 'week' | 'month' | 'year';
export const PERIOD_KINDS: readonly PeriodKind[] = ['day', 'week', 'month', 'year'];

export interface Period {
  readonly kind: PeriodKind;
  /** First day, YYYY-MM-DD, inclusive. */
  readonly from: string;
  /** Last day, inclusive. */
  readonly to: string;
}

const pad = (n: number): string => String(n).padStart(2, '0');

/** The period of `kind` that contains `anchor` (a YYYY-MM-DD date). */
export function periodOf(kind: PeriodKind, anchor: string, weekStart: number): Period {
  const y = anchor.slice(0, 4);
  const m = anchor.slice(0, 7);
  switch (kind) {
    case 'day':
      return { kind, from: anchor, to: anchor };
    case 'week': {
      const from = startOfWeek(anchor, weekStart);
      return { kind, from, to: addDays(from, 6) };
    }
    case 'month':
      return { kind, from: `${m}-01`, to: `${m}-${pad(daysInMonth(m))}` };
    case 'year':
      return { kind, from: `${y}-01-01`, to: `${y}-12-31` };
  }
}

/** Step by `n` periods (negative goes back). Months and years never overflow. */
export function shiftPeriod(p: Period, n: number, weekStart: number): Period {
  switch (p.kind) {
    case 'day':
      return periodOf('day', addDays(p.from, n), weekStart);
    case 'week':
      return periodOf('week', addDays(p.from, 7 * n), weekStart);
    case 'month': {
      const total = Number(p.from.slice(0, 4)) * 12 + Number(p.from.slice(5, 7)) - 1 + n;
      return periodOf('month', `${Math.floor(total / 12)}-${pad((total % 12) + 1)}-01`, weekStart);
    }
    case 'year':
      return periodOf('year', `${Number(p.from.slice(0, 4)) + n}-01-01`, weekStart);
  }
}

/** The period just before this one, the same length of calendar unit. */
export const previousPeriod = (p: Period, weekStart: number): Period =>
  shiftPeriod(p, -1, weekStart);

/** True when `today` falls inside the period. */
export const containsDay = (p: Period, today: string): boolean => p.from <= today && today <= p.to;

/** Future periods cannot be shown: only a period that has started may be selected. */
export const isSelectable = (p: Period, today: string): boolean => p.from <= today;

/** Every YYYY-MM the period touches, oldest first. */
export function monthsOf(p: Period): string[] {
  const out: string[] = [];
  let m = p.from.slice(0, 7);
  const last = p.to.slice(0, 7);
  while (m <= last) {
    out.push(m);
    const total = Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7));
    m = `${Math.floor(total / 12)}-${pad((total % 12) + 1)}`;
  }
  return out;
}

/** Whole days from `from` to `to`, inclusive. */
export const daysIn = (p: Period): number =>
  Math.round((Date.parse(`${p.to}T00:00:00Z`) - Date.parse(`${p.from}T00:00:00Z`)) / 864e5) + 1;

const at = (iso: string): Date => new Date(`${iso}T00:00:00Z`);

/**
 * The label between the arrows: "Today · Sun 29 Nov", "23 – 29 Nov", "November 2026", "2026".
 * A year is added to a day or week label only when it is not `today`'s year.
 */
export function periodLabel(p: Period, locale: string, today: string, todayWord: string): string {
  const f = (opts: Intl.DateTimeFormatOptions, iso: string): string =>
    dateTimeFormat(locale, { ...opts, timeZone: 'UTC' }).format(at(iso));
  const otherYear =
    p.from.slice(0, 4) !== today.slice(0, 4) || p.to.slice(0, 4) !== p.from.slice(0, 4);
  const withYear = otherYear ? ({ year: 'numeric' } as const) : {};
  switch (p.kind) {
    case 'day': {
      const day = f({ weekday: 'short', day: 'numeric', month: 'short', ...withYear }, p.from);
      return p.from === today ? `${todayWord} · ${day}` : day;
    }
    case 'week': {
      const sameMonth = p.from.slice(0, 7) === p.to.slice(0, 7);
      const a = f(sameMonth ? { day: 'numeric' } : { day: 'numeric', month: 'short' }, p.from);
      return `${a} – ${f({ day: 'numeric', month: 'short', ...withYear }, p.to)}`;
    }
    case 'month':
      return f({ month: 'long', year: 'numeric' }, p.from);
    case 'year':
      return f({ year: 'numeric' }, p.from);
  }
}
