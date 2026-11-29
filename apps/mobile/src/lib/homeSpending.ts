/**
 * What Home's "Spent this month" card reads, from the ledger the Personal tab
 * already holds: change against last month, the overall budget (only if one is
 * set) and the three biggest categories. Pure, so it is testable.
 */
import {
  categoryBreakdown,
  personalBudgetProgress,
  spendDelta,
  type CategorySpend,
  type CurrencyCode,
  type PersonalBudget,
  type PersonalTxn,
} from '@waves/core';

export interface HomeSpending {
  /** This month minus last month; null when last month has nothing to compare. */
  delta: bigint | null;
  /** The overall (no-category) budget in this currency; null draws no ring. */
  budget: { limit: bigint; percent: number; over: bigint } | null;
  top: CategorySpend[];
  /** More categories than the three shown. */
  more: boolean;
}

function budgetLine(overall: PersonalBudget, txns: readonly PersonalTxn[], month: string) {
  const p = personalBudgetProgress(overall, txns, month);
  return {
    limit: overall.limit,
    percent: Math.round(p.ratio * 100),
    /** How far past the limit; 0n when within it. */
    over: p.spent > overall.limit ? p.spent - overall.limit : 0n,
  };
}

export function homeSpending(
  txns: readonly PersonalTxn[],
  budgets: readonly PersonalBudget[],
  month: string,
  currency: CurrencyCode,
): HomeSpending {
  const overall = budgets.find(
    (b) => b.category === null && b.currency === currency && b.limit > 0n,
  );
  const rows = categoryBreakdown(txns, month, currency);
  return {
    delta: spendDelta(txns, month, currency)?.delta ?? null,
    budget: overall ? budgetLine(overall, txns, month) : null,
    top: rows.slice(0, 3),
    more: rows.length > 3,
  };
}
