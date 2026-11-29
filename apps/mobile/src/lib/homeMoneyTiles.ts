/**
 * The three figures on Home's "My money" row, from records the app already
 * holds. Pure; a tile with no data is `null` so the row draws a quiet "Add".
 */
import { investedSoFar, monthlySummary } from '@waves/core';
import type { CurrencyCode, PersonalInvestment, PersonalTxn } from '@waves/core';

export interface MoneyFigures {
  /** Income minus spend this month; null when no income is recorded for it. */
  savedThisMonth: bigint | null;
  /** What active investments are worth now (their last value, else money put in). */
  invested: { value: bigint; gainPercent: number | null } | null;
  /** Cash-paid expenses this month; null when none. */
  cashSpent: bigint | null;
}

export function moneyFigures(
  txns: readonly PersonalTxn[],
  investments: readonly PersonalInvestment[],
  month: string,
  currency: CurrencyCode,
): MoneyFigures {
  const m = monthlySummary(txns, month, currency);
  const savedThisMonth = m.income > 0n ? m.income - m.expense : null;

  const active = investments.filter((i) => i.status === 'active' && i.currency === currency);
  let value = 0n;
  let cost = 0n;
  let allValued = true;
  for (const i of active) {
    const put = investedSoFar(i, txns);
    cost += put;
    if (i.currentValue === null) {
      allValued = false;
      value += put;
    } else value += i.currentValue;
  }
  // The trend is only honest when every holding has a stated value to compare with its cost.
  const gainPercent =
    allValued && cost > 0n ? Math.round(Number(((value - cost) * 1000n) / cost)) / 10 : null;
  const invested = active.length > 0 ? { value, gainPercent } : null;

  let cash = 0n;
  for (const t of txns) {
    if (
      t.kind === 'expense' &&
      t.paymentMethod === 'cash' &&
      t.currency === currency &&
      t.date.startsWith(month)
    )
      cash += t.amount;
  }
  return { savedThisMonth, invested, cashSpent: cash > 0n ? cash : null };
}
