/**
 * The exchange rate on a foreign-currency expense. The maths is @waves/core's
 * (exact rationals, ADR-003); this is the browser's glue: reading what a person
 * typed, the group's pinned rate, and the `fx-rate` function the phone also uses.
 */

import {
  convertWithRecord,
  groupFxRate,
  money as coreMoney,
  rateFromDecimal,
  rateToDecimal,
  toFxRecord,
  usableFx,
  fromFxRecord,
  type CurrencyCode,
  type FxRecord,
  type GroupFxRates,
} from '@waves/core';

import { supabase } from '@/lib/waves';

/** "91.25" as `1 from = 91.25 to`, or null for anything that is not a positive decimal. */
export function fxFromText(
  text: string,
  from: CurrencyCode,
  to: CurrencyCode,
  source = 'manual',
): FxRecord | null {
  const clean = text.trim().replace(/,/g, '.');
  if (from === to || !/^\d+(\.\d+)?$/.test(clean) || /^0*(\.0*)?$/.test(clean)) return null;
  try {
    return toFxRecord(rateFromDecimal(clean, from, to, { source }));
  } catch {
    return null;
  }
}

/**
 * The rate as it is typed back into the field: six decimals, and for a rate below one
 * six significant digits, so 1 VND = 0.0000379123 USD is not cut to 0.000038. Text only:
 * keep the record itself for the rate that is stored.
 */
export function fxToText(record: FxRecord): string {
  const rate = fromFxRecord(record);
  let places = 6;
  for (let scaled = rate.num * 10n; scaled < rate.den && places < 18; scaled *= 10n) places += 1;
  return rateToDecimal(rate, places);
}

/** The group's pinned rate for this pair, as a record, or null. */
export function pinnedFx(
  rates: GroupFxRates | null | undefined,
  from: CurrencyCode,
  to: CurrencyCode,
): FxRecord | null {
  const rate = groupFxRate(rates, from, to);
  return rate ? toFxRecord(rate) : null;
}

/** What `amount` is worth in the group's currency at `fx`, in minor units. */
export function convertedMinor(amount: bigint, from: CurrencyCode, fx: FxRecord): bigint {
  return convertWithRecord(coreMoney(amount, from), fx).minor;
}

export type FxFetch =
  | { kind: 'fresh'; record: FxRecord }
  /** A rate from another day: offered, never applied unasked. */
  | { kind: 'stale'; record: FxRecord; day: string }
  | { kind: 'none' };

/** Split the function's reply, as the phone does: `stale` and `day` never reach the stored record. */
export function readFxReply(data: unknown): FxFetch {
  const { stale, day, ...record } = (data ?? {}) as FxRecord & { stale?: unknown; day?: unknown };
  if (!record || typeof record.num !== 'string' || typeof record.den !== 'string') {
    return { kind: 'none' };
  }
  if (stale !== true) return { kind: 'fresh', record: record as FxRecord };
  return typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day)
    ? { kind: 'stale', record: record as FxRecord, day }
    : { kind: 'none' };
}

/** Ask the server for the mid-market rate on `date`. Never throws: no rate is a normal answer. */
export async function fetchFx(
  from: CurrencyCode,
  to: CurrencyCode,
  date?: string,
): Promise<FxFetch> {
  // A local day ahead of UTC (IST early morning) is "the future" to the server: ask for the latest.
  const day =
    date && date <= new Date().toISOString().slice(0, 10)
      ? `&date=${encodeURIComponent(date)}`
      : '';
  try {
    const { data, error } = await supabase.functions.invoke(
      `fx-rate?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}${day}&stale=1`,
      { method: 'GET' },
    );
    if (error) return { kind: 'none' };
    return readFxReply(data);
  } catch {
    return { kind: 'none' };
  }
}

/**
 * What a foreign bill's amount counts as in the group's currency, or null when
 * the stored rate does not describe that pair (a wrong-currency figure, or a
 * rate core's convert would throw on).
 */
export function groupAmountOf(
  amount: bigint,
  currency: string,
  groupCurrency: string,
  fx: FxRecord | null | undefined,
): bigint | null {
  if (!fx || currency === groupCurrency || usableFx(fx, currency, groupCurrency) === null) {
    return null;
  }
  return convertedMinor(amount, currency as CurrencyCode, fx);
}
