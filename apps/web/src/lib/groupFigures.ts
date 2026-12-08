import { toExpenseSnapshot, type Expense } from '@waves/api-client';
import { toLedgerSnapshots, type NetBalances } from '@waves/core';

export interface CurrencyAmount {
  currency: string;
  amount: bigint;
}

/**
 * What the group has spent, per currency, the way the ledger counts it: when
 * the group converts foreign bills at their saved rate they are summed into the
 * group currency; bills without a rate stay as their own subtotal. The group's
 * currency comes first.
 */
export function spentTotals(
  expenses: readonly Expense[],
  currency: string,
  convertToGroupCurrency: boolean,
): CurrencyAmount[] {
  const live = expenses.filter((expense) => !expense.deleted_at && expense.currentVersion);
  const snapshots = toLedgerSnapshots(
    live.map((expense) => toExpenseSnapshot(expense)),
    {
      default_currency: currency,
      convert_to_group_currency: convertToGroupCurrency,
    },
  );
  const totals = new Map<string, bigint>();
  for (const snapshot of snapshots) {
    if (snapshot.deletedAt) continue;
    totals.set(snapshot.currency, (totals.get(snapshot.currency) ?? 0n) + snapshot.amount);
  }
  return [...totals]
    .map(([code, amount]) => ({ currency: code, amount }))
    .sort((a, b) => Number(b.currency === currency) - Number(a.currency === currency));
}

/** A member's non-zero balance in every currency, the group's own first. */
export function memberNets(net: NetBalances, memberId: string, currency: string): CurrencyAmount[] {
  const out: CurrencyAmount[] = [];
  for (const [code, balances] of net) {
    const amount = balances.get(memberId as never) ?? 0n;
    if (amount !== 0n) out.push({ currency: code, amount });
  }
  return out.sort((a, b) => Number(b.currency === currency) - Number(a.currency === currency));
}
