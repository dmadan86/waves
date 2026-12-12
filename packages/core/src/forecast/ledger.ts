import { addPlanDays } from '../personal/plan';
import { incomeByDay } from './income';
import type { FixedCost, IncomeStream, Ledger } from './types';

export interface LedgerInput {
  readonly today: string;
  readonly days: number;
  readonly streams: readonly IncomeStream[];
  readonly fixed: readonly FixedCost[];
  readonly variablePerDay: bigint;
  readonly openingBalance: bigint | null;
}

/** Builds daily running balances in conservative, expected, and committed bands. */
export function buildLedger(input: LedgerInput): Ledger {
  const count = Math.max(1, Math.floor(input.days));
  const income = incomeByDay(input.streams, input.today, count);
  let low = input.openingBalance ?? 0n,
    expected = low,
    committed = low;
  const rows = Array.from({ length: count }, (_, i) => {
    const date = addPlanDays(input.today, i);
    const inc = income[i]!;
    const fixed = input.fixed
      .filter((x) => x.date === date || (i === 0 && x.date < input.today))
      .reduce((s, x) => s + x.amount, 0n);
    low += inc.low - fixed - input.variablePerDay - input.variablePerDay / 10n;
    expected += inc.expected - fixed - input.variablePerDay;
    committed += inc.low - fixed;
    return { date, income: inc, fixed, variable: input.variablePerDay, low, expected, committed };
  });
  const tight = rows.reduce((a, b) => (b.low < a.low ? b : a), rows[0]!);
  return {
    days: rows,
    opening: input.openingBalance ?? 0n,
    openingKnown: input.openingBalance !== null,
    tightest: { date: tight.date, low: tight.low, expected: tight.expected },
  };
}

/** Reserves five percent of conservative income in the first 30 ledger days. */
export function bufferFor(ledger: Ledger): bigint {
  const total = ledger.days.slice(0, 30).reduce((s, d) => s + d.income.low, 0n);
  return total > 0n ? (total * 5n) / 100n : 0n;
}
