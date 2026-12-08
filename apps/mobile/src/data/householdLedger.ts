/**
 * A shared space's money in Personal's own shape (`PersonalTxn`, `PersonalBudget`), so Personal's
 * Home and Recap can draw a couple, family, home or pot without a copy of either. The group's
 * total spend counts (as everywhere on the household home), one currency at a time.
 */
import { useMemo } from 'react';
import {
  fallbackCurrency,
  type CurrencyCode,
  type PersonalBudget,
  type PersonalTxn,
} from '@waves/core';

import { toSnapshot, useGroup, useGroupBudget } from '@/data/hooks';

export function useHouseholdLedger(groupId: string | undefined): {
  readonly txns: readonly PersonalTxn[];
  readonly budgets: readonly PersonalBudget[];
  readonly currency: CurrencyCode;
} {
  const { group, expenses } = useGroup(groupId ?? '');
  const budget = useGroupBudget(groupId ?? '');
  const currency = (group.data?.default_currency ?? fallbackCurrency()) as CurrencyCode;
  const minor = budget.data?.amountMinor ?? null;
  const txns = useMemo(
    () =>
      expenses.rows
        // toSnapshot is null for a malformed amount: skip the row rather than crash the screen.
        .filter((row) => row.currentVersion && !row.deleted_at && toSnapshot(row))
        .map((row): PersonalTxn => ({
          id: row.id,
          kind: 'expense',
          amount: BigInt(row.currentVersion!.amount),
          currency: row.currentVersion!.currency as CurrencyCode,
          category: row.currentVersion!.category,
          note: row.currentVersion!.description,
          date: row.currentVersion!.expense_date,
          loanId: null,
          recurringId: null,
        })),
    [expenses.rows],
  );
  const budgets = useMemo<PersonalBudget[]>(
    () =>
      minor !== null && minor > 0n
        ? [{ id: 'household', category: null, limit: minor, currency }]
        : [],
    [minor, currency],
  );
  return { txns, budgets, currency };
}
