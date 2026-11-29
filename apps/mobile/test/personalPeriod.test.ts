import { describe, expect, it } from 'vitest';
import type { PersonalBudget, PersonalTxn } from '@waves/core';

import { periodOf } from '../src/lib/period';
import { periodFigures } from '../src/lib/personalPeriod';

const txn = (id: string, date: string, amount: bigint, o: Partial<PersonalTxn> = {}): PersonalTxn =>
  ({
    id,
    kind: 'expense',
    amount,
    currency: 'INR',
    category: 'food',
    note: null,
    date,
    loanId: null,
    recurringId: null,
    ...o,
  }) as PersonalTxn;

const txns: PersonalTxn[] = [
  txn('a', '2026-11-29', 100n),
  txn('b', '2026-11-28', 300n, { category: 'travel' }),
  txn('c', '2026-11-20', 50n),
  txn('d', '2026-10-15', 200n),
  txn('i', '2026-11-01', 1000n, { kind: 'income', category: 'inc.salary' }),
  txn('usd', '2026-11-29', 999n, { currency: 'USD' }),
];
const budget = { id: 'b', category: null, limit: 1000n, currency: 'INR' } as PersonalBudget;
const f = (
  kind: 'day' | 'week' | 'month' | 'year',
  anchor = '2026-11-29',
  budgets: PersonalBudget[] = [],
) =>
  periodFigures({
    txns,
    budgets,
    currency: 'INR',
    period: periodOf(kind, anchor, 1),
    weekStart: 1,
  });

describe('periodFigures', () => {
  it('day: that day only, in the chosen currency, with the change on the day before', () => {
    const d = f('day');
    expect(d.spent).toBe(100n);
    expect(d.delta).toBe(-200n); // 28 Nov spent 300
    expect(d.categories.map((c) => c.category)).toEqual(['food']);
    expect(d.income).toBeNull();
  });
  it('week: per-day bars and categories biggest first', () => {
    const w = f('week');
    expect(w.byDay).toEqual({ '2026-11-29': 100n, '2026-11-28': 300n });
    expect(w.spent).toBe(400n);
    expect(w.categories.map((c) => c.category)).toEqual(['travel', 'food']);
    expect(w.categories[0]!.share).toBe(0.75);
    expect(w.delta).toBe(350n); // previous week (16-22 Nov) spent 50
  });
  it('month: income and saved only when income exists, budget only when set', () => {
    const m = f('month');
    expect(m.spent).toBe(450n);
    expect(m.income).toBe(1000n);
    expect(m.saved).toBe(550n);
    expect(m.budget).toBeNull();
    expect(f('month', '2026-11-29', [budget]).budget?.limit).toBe(1000n);
    const oct = f('month', '2026-10-10');
    expect(oct.income).toBeNull();
    expect(oct.saved).toBeNull();
  });
  it('year sums every month; no delta when the year before was empty', () => {
    const y = f('year');
    expect(y.spent).toBe(650n);
    expect(y.income).toBe(1000n);
    expect(y.delta).toBeNull();
    expect(y.budget).toBeNull();
  });
});
