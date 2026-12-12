/** The income sheet's answers turned into the engine's IncomeStream, and back. */

import type { CurrencyCode, IncomeShape, IncomeStream } from '@waves/core';

/** A business month's low figure is this share of a usual month (the sheet asks for one number). */
const IRREGULAR_LOW_PERCENT = 60n;

export interface IncomeForm {
  readonly id: string;
  readonly shape: IncomeShape;
  readonly name: string;
  /** Per payment (daily: per working day; irregular: a usual month). */
  readonly amount: bigint;
  /** YYYY-MM-DD of the next payment (fixed, periodic, rental). */
  readonly nextDate: string | null;
  /** periodic: every N months. */
  readonly everyMonths: number;
  /** daily: 0 = Monday … 6 = Sunday. */
  readonly workDays: readonly number[];
  /** rental: lease end. */
  readonly endDate: string | null;
}

/** The usual first guess for a payday: the 1st of next month, so a new income needs no date pick. */
export function firstOfNextMonth(today: string): string {
  const [y, m] = today.split('-').map(Number);
  return m === 12 ? `${y! + 1}-01-01` : `${y}-${String(m! + 1).padStart(2, '0')}-01`;
}

export const DEFAULT_WORK_DAYS: readonly number[] = [0, 1, 2, 3, 4, 5];

export function formValid(f: IncomeForm): boolean {
  if (f.amount <= 0n) return false;
  if (f.shape === 'daily') return f.workDays.length > 0;
  if (f.shape === 'irregular') return true;
  if (!f.nextDate) return false;
  if (f.shape === 'periodic' && !(f.everyMonths >= 2 && f.everyMonths <= 12)) return false;
  return true;
}

export function streamFromForm(f: IncomeForm, currency: CurrencyCode): IncomeStream {
  const base = {
    id: f.id,
    name: f.name.trim(),
    shape: f.shape,
    currency,
    cadence: 'monthly' as const,
    interval: 1,
    secondDay: null,
    anchorDate: null,
    endDate: null,
    workDays: [] as number[],
    low: null,
    expected: null,
    amount: f.amount,
    source: 'declared' as const,
  };
  switch (f.shape) {
    case 'fixed':
      return { ...base, anchorDate: f.nextDate };
    case 'periodic':
      return { ...base, anchorDate: f.nextDate, interval: f.everyMonths };
    case 'rental':
      return { ...base, anchorDate: f.nextDate, endDate: f.endDate };
    case 'daily':
      return { ...base, workDays: [...f.workDays].sort((a, b) => a - b) };
    case 'irregular':
      return {
        ...base,
        amount: null,
        expected: f.amount,
        low: (f.amount * IRREGULAR_LOW_PERCENT) / 100n,
      };
  }
}

export function formFromStream(s: IncomeStream): IncomeForm {
  return {
    id: s.id,
    shape: s.shape,
    name: s.name,
    amount: (s.shape === 'irregular' ? s.expected : s.amount) ?? 0n,
    nextDate: s.anchorDate,
    everyMonths: s.shape === 'periodic' ? s.interval : 3,
    workDays: s.workDays.length > 0 ? s.workDays : DEFAULT_WORK_DAYS,
    endDate: s.endDate,
  };
}

/** A detected stream confirmed as the person's own. */
export const confirmStream = (s: IncomeStream): IncomeStream => ({ ...s, source: 'declared' });
