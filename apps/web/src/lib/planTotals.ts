import { byCodeUnit } from '@waves/core';

/**
 * The rows of the Plan page's summary strip. With nothing itemised for a
 * currency, the trip's overall budget (when it has one in that currency) is
 * the figure spend is read against, so setting a budget moves the strip.
 */
export interface PlanTotalRow {
  currency: string;
  planned: bigint;
  spent: bigint;
  /** What spend is read against: the itemised plan, else the overall cap, else 0. */
  budget: bigint;
  /** Positive is over. */
  over: bigint;
}

export function planTotalRows(
  planned: Readonly<Record<string, bigint>>,
  spent: Readonly<Record<string, bigint>>,
  variance: Readonly<Record<string, bigint>>,
  cap: { amountMinor: bigint; currency: string } | null,
): PlanTotalRow[] {
  const currencies = new Set(Object.keys(variance));
  if (cap) currencies.add(cap.currency);
  return [...currencies].sort(byCodeUnit).map((currency) => {
    const itemised = planned[currency] ?? 0n;
    const spend = spent[currency] ?? 0n;
    const budget = itemised > 0n ? itemised : cap?.currency === currency ? cap.amountMinor : 0n;
    const over = itemised > 0n ? (variance[currency] ?? 0n) : budget > 0n ? spend - budget : 0n;
    return { currency, planned: itemised, spent: spend, budget, over };
  });
}
