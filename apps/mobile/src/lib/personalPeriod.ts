/**
 * Every figure Personal Home draws for the selected Day | Week | Month | Year, from the ledger the
 * tab already holds. Built on the helpers Home used for its month card (`spendEntries` is the
 * everyday-spend filter, `monthlySummary` the income/expense, `budgetsOverview` the budget), so a
 * period never disagrees with Transactions or Reports. Pure.
 */
import {
  monthlySummary,
  type CurrencyCode,
  type PersonalBudget,
  type PersonalTxn,
} from '@waves/core';

import { budgetsOverview, type BudgetsOverview } from '@/lib/budgetsOverview';
import { spendByDate, spendEntries } from '@/lib/calm/weekPace';
import { monthsOf, previousPeriod, type Period } from '@/lib/period';

export interface PeriodCategory {
  /** The stored category value; null for an uncategorised entry. */
  readonly category: string | null;
  readonly spent: bigint;
  readonly count: number;
  /** 0-1 share of the period's spend. */
  readonly share: number;
}

export interface PeriodFigures {
  readonly spent: bigint;
  /** This period's spend minus the one before it; null when the one before had no spend. */
  readonly delta: bigint | null;
  /** Spend per ISO date; the Week bars read it. */
  readonly byDay: Readonly<Record<string, bigint>>;
  /** Biggest first. */
  readonly categories: readonly PeriodCategory[];
  /** Month and Year only, and only when income was recorded. */
  readonly income: bigint | null;
  /** Income minus everything that went out; null without income. */
  readonly saved: bigint | null;
  /** Month only, and only when a budget exists. */
  readonly budget: BudgetsOverview | null;
}

export function periodFigures(input: {
  txns: readonly PersonalTxn[];
  budgets: readonly PersonalBudget[];
  currency: CurrencyCode;
  period: Period;
  weekStart: number;
}): PeriodFigures {
  const { txns, budgets, currency, period, weekStart } = input;
  const entries = spendEntries(txns, currency, period.from, period.to);
  const spent = entries.reduce((sum, e) => sum + e.amount, 0n);
  const prev = previousPeriod(period, weekStart);
  const prevSpent = spendEntries(txns, currency, prev.from, prev.to).reduce(
    (sum, e) => sum + e.amount,
    0n,
  );

  const by = new Map<string | null, { spent: bigint; count: number }>();
  for (const e of entries) {
    const row = by.get(e.category) ?? { spent: 0n, count: 0 };
    by.set(e.category, { spent: row.spent + e.amount, count: row.count + 1 });
  }
  const categories = [...by]
    .map(([category, row]) => ({
      category,
      ...row,
      // Integer maths first, then one divide: no float touches the money.
      share: spent > 0n ? Number((row.spent * 10_000n) / spent) / 10_000 : 0,
    }))
    .sort((a, b) =>
      b.spent === a.spent
        ? String(a.category).localeCompare(String(b.category))
        : b.spent > a.spent
          ? 1
          : -1,
    );

  let income: bigint | null = null;
  let saved: bigint | null = null;
  if (period.kind === 'month' || period.kind === 'year') {
    let inc = 0n;
    let out = 0n;
    for (const m of monthsOf(period)) {
      const s = monthlySummary(txns, m, currency);
      inc += s.income;
      out += s.expense;
    }
    if (inc > 0n) {
      income = inc;
      saved = inc - out;
    }
  }

  return {
    spent,
    delta: prevSpent > 0n ? spent - prevSpent : null,
    byDay: period.kind === 'week' ? spendByDate(txns, currency, period.from, period.to) : {},
    categories,
    income,
    saved,
    budget:
      period.kind === 'month'
        ? budgetsOverview(budgets, txns, period.from.slice(0, 7), currency)
        : null,
  };
}
