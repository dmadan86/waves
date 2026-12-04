/** Pay wages: one person's editable row, and how it becomes wage terms. Pure (no React, no I/O). */

import { formatMinorInput, parseMinorInput } from '../money/input';
import type { CurrencyCode } from '../money/currency';
import { allowanceAmount } from './index';
import type { WageTerms } from './phase4';

export type WageMode = 'days_rate' | 'hours_rate' | 'qty_rate' | 'fixed_weekly' | 'fixed_monthly';
export type PayType = 'daily' | 'weekly' | 'monthly' | 'hourly' | 'piece';

export interface WageRow {
  readonly mode: WageMode;
  readonly days: string;
  readonly hours: string;
  readonly qty: string;
  readonly unit: string;
  /** Hourly or per-piece rate, as typed (major units). */
  readonly rate: string;
  readonly fixed: string;
  readonly otHours: string;
  readonly otRate: string;
  /** Advance to take back; blank = the maximum. */
  readonly recovery: string;
  readonly deductions: readonly { readonly label: string; readonly amount: string }[];
  /** Signed round-off, as typed. */
  readonly rounding: string;
  /** Cash paid now; blank = all of it. */
  readonly payNow: string;
  /** Pay the wages still due from an earlier part payment with this line. */
  readonly includeDue: boolean;
}

export interface SavedPay {
  readonly payType?: PayType | null;
  readonly payAmountMinor?: string | null;
  readonly hourlyRateMinor?: string | null;
  readonly otRateMinor?: string | null;
}

/** The pay type a mode saves as, and back. */
export const MODE_PAY_TYPE: Readonly<Record<WageMode, PayType>> = {
  days_rate: 'daily',
  hours_rate: 'hourly',
  qty_rate: 'piece',
  fixed_weekly: 'weekly',
  fixed_monthly: 'monthly',
};
const PAY_TYPE_MODE: Readonly<Record<PayType, WageMode>> = {
  daily: 'days_rate',
  hourly: 'hours_rate',
  piece: 'qty_rate',
  weekly: 'fixed_weekly',
  monthly: 'fixed_monthly',
};

const text = (minor: string | null | undefined, currency: CurrencyCode): string =>
  minor ? formatMinorInput(BigInt(minor), currency) : '';

/** What a person's row starts with: their saved pay type, else daily when they have a rate, else a typed amount. */
export function startingRow(input: {
  readonly saved: SavedPay;
  readonly dailyRate: bigint;
  readonly currency: CurrencyCode;
  /** From attendance for the period. */
  readonly daysText: string;
  readonly hoursText: string;
  readonly otHoursText: string;
  /** Days the period covers. A saved monthly salary is only prefilled for a month-long period. */
  readonly periodDays?: number;
}): WageRow {
  const { saved, currency } = input;
  const mode: WageMode = saved.payType
    ? PAY_TYPE_MODE[saved.payType]
    : input.dailyRate > 0n
      ? 'days_rate'
      : 'fixed_weekly';
  const amount = text(saved.payAmountMinor, currency);
  return {
    mode,
    days: input.daysText,
    hours: input.hoursText,
    qty: '',
    unit: '',
    rate:
      mode === 'hours_rate'
        ? text(saved.hourlyRateMinor ?? saved.payAmountMinor, currency)
        : mode === 'qty_rate'
          ? amount
          : '',
    fixed:
      mode === 'fixed_weekly' || (mode === 'fixed_monthly' && (input.periodDays ?? 0) >= 28)
        ? amount
        : '',
    otHours: input.otHoursText,
    otRate: text(saved.otRateMinor, currency),
    recovery: '',
    deductions: [],
    rounding: '',
    payNow: '',
    includeDue: false,
  };
}

/** A signed amount as typed ("-0.5", "−1"): minor units, or null when it is not a number. */
export function parseSignedMinor(textValue: string, currency: CurrencyCode): bigint | null {
  const t = textValue.trim();
  if (t === '') return 0n;
  const negative = t.startsWith('-') || t.startsWith('−');
  const body = negative || t.startsWith('+') ? t.slice(1) : t;
  if (!/^\d*\.?\d*$/.test(body) || body === '' || body === '.') return null;
  const v = parseMinorInput(body, currency);
  return negative ? -v : v;
}

/**
 * The row as wage terms. `terms` is null while the main figure is missing (the line is simply not
 * in the run yet); `invalid` is true when something typed cannot be used (overtime without a rate,
 * a deduction without a name, a round-off that is not a number), so the screen can say so.
 */
export function rowTerms(
  row: WageRow,
  ctx: {
    readonly currency: CurrencyCode;
    readonly dailyRate: bigint;
    readonly dueOutstanding: bigint;
  },
): { terms: WageTerms | null; invalid: boolean } {
  const { currency } = ctx;
  let invalid = false;
  let main: WageTerms | null = null;
  if (row.mode === 'days_rate') {
    // No daily rate yet is not a rate of zero: the line waits until one is set.
    if (ctx.dailyRate > 0n && allowanceAmount(row.days, ctx.dailyRate) !== null)
      main = { calcMode: 'days_rate', days: row.days.trim(), rateMinor: ctx.dailyRate };
  } else if (row.mode === 'hours_rate') {
    if (row.hours.trim() !== '' && row.rate.trim() !== '')
      main = {
        calcMode: 'hours_rate',
        hours: row.hours.trim(),
        rateMinor: parseMinorInput(row.rate, currency),
      };
  } else if (row.mode === 'qty_rate') {
    if (row.qty.trim() !== '' && row.rate.trim() !== '')
      main = {
        calcMode: 'qty_rate',
        qty: row.qty.trim(),
        unitLabel: row.unit.trim().slice(0, 20) || null,
        rateMinor: parseMinorInput(row.rate, currency),
      };
  } else if (row.fixed.trim() !== '') {
    main = { calcMode: row.mode, fixedMinor: parseMinorInput(row.fixed, currency) };
  }
  if (!main) return { terms: null, invalid: false };

  const extra: Partial<{ -readonly [K in keyof WageTerms]: WageTerms[K] }> = {};
  if (row.otHours.trim() !== '') {
    if (row.otRate.trim() === '') invalid = true;
    else {
      extra.otHours = row.otHours.trim();
      extra.otRateMinor = parseMinorInput(row.otRate, currency);
    }
  }
  if (row.recovery.trim() !== '') extra.recoveryMinor = parseMinorInput(row.recovery, currency);
  const deductions: { label: string; amountMinor: bigint }[] = [];
  for (const d of row.deductions) {
    if (d.label.trim() === '' && d.amount.trim() === '') continue;
    const amountMinor = parseMinorInput(d.amount, currency);
    if (d.label.trim() === '' || amountMinor <= 0n) invalid = true;
    else deductions.push({ label: d.label.trim().slice(0, 40), amountMinor });
  }
  if (deductions.length > 0) extra.deductions = deductions;
  const rounding = parseSignedMinor(row.rounding, currency);
  if (rounding === null) invalid = true;
  else if (rounding !== 0n) extra.roundingMinor = rounding;
  if (row.includeDue && ctx.dueOutstanding > 0n) extra.dueMinor = ctx.dueOutstanding;
  if (row.payNow.trim() !== '') extra.paidMinor = parseMinorInput(row.payNow, currency);
  return { terms: { ...main, ...extra }, invalid };
}

/** The saved-pay fields to send when the owner keeps this row's pay on the person; null when the mode has none. */
export function payToSave(
  row: WageRow,
  currency: CurrencyCode,
): { payType: PayType; payAmountMinor: string; hourlyRateMinor?: string } | null {
  if (row.mode === 'days_rate') return null;
  const minor = parseMinorInput(
    row.mode === 'fixed_weekly' || row.mode === 'fixed_monthly' ? row.fixed : row.rate,
    currency,
  );
  if (minor <= 0n) return null;
  return {
    payType: MODE_PAY_TYPE[row.mode],
    payAmountMinor: minor.toString(),
    ...(row.mode === 'hours_rate' ? { hourlyRateMinor: minor.toString() } : {}),
  };
}
