/**
 * A trip's per-category caps against what each category has cost. The reading is
 * @waves/core's (`spendByCategory`, `budgetProgress`); this only shapes the rows.
 * A cap measures the whole group's spend in its own currency, never converted.
 */

import {
  budgetProgress,
  spendByCategory,
  type BudgetProgress,
  type CategorisedExpense,
} from '@waves/core';
import type { Expense, GroupRow } from '@waves/api-client';

export function categorisedExpenses(expenses: readonly Expense[]): CategorisedExpense[] {
  const out: CategorisedExpense[] = [];
  for (const expense of expenses) {
    const version = expense.currentVersion;
    if (!version || expense.deleted_at) continue;
    out.push({
      category: version.category,
      currency: version.currency,
      amountMinor: BigInt(version.amount),
    });
  }
  return out;
}

export interface CategoryBudgetRow {
  readonly category: string;
  readonly progress: BudgetProgress;
}

/** Capped categories, the ones furthest over or closest to their cap first. */
export function categoryBudgetRows(
  group: Pick<GroupRow, 'category_budgets'> | null,
  expenses: readonly Expense[],
): CategoryBudgetRow[] {
  const caps = group?.category_budgets ?? {};
  const spend = spendByCategory(categorisedExpenses(expenses));
  const rows: CategoryBudgetRow[] = [];
  for (const [category, cap] of Object.entries(caps)) {
    const progress = budgetProgress(
      { amountMinor: BigInt(cap.amountMinor), currency: cap.currency },
      spend.get(category),
    );
    if (progress) rows.push({ category, progress });
  }
  return rows.sort((a, b) => {
    if (a.progress.ratio !== b.progress.ratio) return b.progress.ratio - a.progress.ratio;
    return a.category < b.category ? -1 : 1;
  });
}
