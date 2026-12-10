/**
 * The figures a dashboard hero shows, worked out from what the phone already holds. Pure.
 *
 * Personal: this month's spend as the headline, then income, what is left of it (net) and
 * the bills due within the week (late ones included). Built on `periodFigures`, so the
 * hero never disagrees with Personal's own month breakdown or with Reports.
 */
import type { CurrencyCode, PersonalBudget, PersonalTxn } from '@waves/core';

import { periodOf } from '@/lib/period';
import { periodFigures } from '@/lib/personalPeriod';

/** How far ahead the hero's "due" figure looks. */
export const DUE_HORIZON_DAYS = 7;

export interface PersonalHeroFigures {
  readonly spent: bigint;
  /** This month's income; 0 when none was recorded. */
  readonly income: bigint;
  /** Income minus everything that went out; null without income (no claim either way). */
  readonly net: bigint | null;
}

export function personalHeroFigures(input: {
  txns: readonly PersonalTxn[];
  budgets: readonly PersonalBudget[];
  currency: string;
  today: string;
  weekStart: number;
}): PersonalHeroFigures {
  const figures = periodFigures({
    txns: input.txns,
    budgets: input.budgets,
    currency: input.currency as CurrencyCode,
    period: periodOf('month', input.today, input.weekStart),
    weekStart: input.weekStart,
  });
  return { spent: figures.spent, income: figures.income ?? 0n, net: figures.saved };
}

/** A row that may be a bill: Personal's upcoming rows and a household's both fit. */
export interface DueRow {
  readonly kind: string;
  readonly inDays: number;
  readonly amount?: bigint;
  readonly currency?: string;
  readonly income?: boolean;
  readonly raise?: unknown;
  readonly overdue?: boolean;
}

export interface DueSummary {
  readonly count: number;
  readonly total: bigint;
  /** Some of them are already late. */
  readonly overdue: boolean;
}

/**
 * The bills to pay within `days` (and any already late), in one currency. Income rules and
 * other currencies are left out: there is no total across currencies (ADR-004).
 */
export function dueSummary(
  rows: readonly DueRow[],
  currency: string,
  days: number = DUE_HORIZON_DAYS,
): DueSummary {
  let count = 0;
  let total = 0n;
  let overdue = false;
  for (const row of rows) {
    if (row.kind !== 'bill' || row.income || row.raise) continue;
    if (row.amount === undefined || row.currency !== currency) continue;
    if (row.inDays > days) continue;
    count += 1;
    total += row.amount;
    if (row.inDays < 0 || row.overdue) overdue = true;
  }
  return { count, total, overdue };
}
