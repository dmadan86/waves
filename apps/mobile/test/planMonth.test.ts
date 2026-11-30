import { describe, expect, it } from 'vitest';
import type { PersonalRecurring, PersonalTxn } from '@waves/core';

import {
  daysLate,
  donutSlices,
  foldRows,
  monthPlan,
  planTotals,
  splitUpcoming,
  sumsByCurrency,
  type PlanItem,
} from '../src/lib/planMonth';

const rule = (
  id: string,
  kind: 'income' | 'expense',
  amount: bigint,
  category: string | null,
  day: string,
  active = true,
) =>
  ({
    id,
    txnKind: kind,
    amount,
    currency: 'INR',
    category,
    note: id,
    cadence: 'monthly',
    interval: 1,
    secondDay: null,
    anchorDate: `2026-10-${day}`,
    nextDate: `2026-11-${day}`,
    endDate: null,
    autoPost: false,
    active,
  }) as unknown as PersonalRecurring;

const month = { from: '2026-11-01', to: '2026-11-30' };
const rules = [
  rule('rent', 'expense', 30000n, 'home', '03'),
  rule('sip', 'expense', 10000n, 'bills', '20'),
  rule('pay', 'income', 90000n, 'salary', '01'),
  rule('old', 'expense', 5000n, 'bills', '10', false),
];
const paidPay = {
  id: 'x',
  kind: 'income',
  amount: 90000n,
  currency: 'INR',
  recurringId: 'pay',
  date: '2026-11-01',
} as unknown as PersonalTxn;

describe('planMonth', () => {
  const items = monthPlan(rules, [paidPay], month, '2026-11-10');
  it('plans live rules by date and skips paused', () => {
    expect(items.map((i) => i.rule.id)).toEqual(['pay', 'rent', 'sip']);
  });
  it('totals in, out and left', () => {
    expect(planTotals(items)).toEqual({ inTotal: 90000n, outTotal: 40000n, left: 50000n });
  });
  it('splits paid from due and counts days late', () => {
    const { due, paid } = splitUpcoming(items);
    expect(paid.map((i) => i.rule.id)).toEqual(['pay']);
    expect(due.map((i) => i.rule.id)).toEqual(['rent', 'sip']);
    expect(daysLate(due[0]!, '2026-11-10')).toBe(7);
    expect(daysLate(due[1]!, '2026-11-10')).toBe(0);
  });
  it('donut: top slices + Other, percents add to 100', () => {
    const many = ['a', 'b', 'c', 'd', 'e', 'f'].map((c, i) =>
      rule(c, 'expense', BigInt(100 * (i + 1)), c, '05'),
    );
    const s = donutSlices(monthPlan(many, [], month, '2026-11-01'));
    expect(s).toHaveLength(5);
    expect(s[4]!.other).toBe(true);
    expect(s.reduce((n, x) => n + x.percent, 0)).toBe(100);
    expect(donutSlices([])).toEqual([]);
  });
  it('folds long sections to six', () => {
    const rows = [1, 2, 3, 4, 5, 6, 7, 8];
    expect(foldRows(rows, false)).toEqual({ shown: [1, 2, 3, 4, 5, 6], hidden: 2 });
    expect(foldRows(rows, true).hidden).toBe(0);
    expect(foldRows([1, 2], false).hidden).toBe(0);
  });
});

describe('sumsByCurrency', () => {
  it('never adds two currencies together; the default currency leads', () => {
    const item = (currency: string, amount: bigint): PlanItem =>
      ({ rule: { currency }, amount }) as unknown as PlanItem;
    const items = [item('USD', 20n), item('INR', 500n), item('AED', 7n), item('INR', 100n)];
    expect(sumsByCurrency(items, 'INR')).toEqual([
      { currency: 'INR', amount: 600n },
      { currency: 'AED', amount: 7n },
      { currency: 'USD', amount: 20n },
    ]);
    expect(sumsByCurrency(items, 'GBP')[0]).toEqual({ currency: 'AED', amount: 7n });
    expect(sumsByCurrency([], 'INR')).toEqual([]);
  });
});
