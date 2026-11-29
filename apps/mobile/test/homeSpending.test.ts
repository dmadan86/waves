import { describe, expect, it } from 'vitest';
import type { PersonalBudget, PersonalTxn } from '@waves/core';

import { homeSpending } from '../src/lib/homeSpending';
import { wholeAmount } from '../src/lib/homeToday';

const txn = (id: string, amount: bigint, category: string | null, date: string): PersonalTxn =>
  ({
    id,
    kind: 'expense',
    amount,
    currency: 'INR',
    category,
    note: null,
    date,
    loanId: null,
    recurringId: null,
  }) as PersonalTxn;

describe('homeSpending', () => {
  const txns = [
    txn('1', 500n, 'food', '2026-11-02'),
    txn('2', 300n, 'travel', '2026-11-03'),
    txn('3', 200n, 'shopping', '2026-11-04'),
    txn('4', 100n, 'bills', '2026-11-05'),
    txn('5', 800n, 'food', '2026-10-05'),
  ];

  it('takes the top three categories and flags the rest', () => {
    const r = homeSpending(txns, [], '2026-11', 'INR');
    expect(r.top.map((c) => c.category)).toEqual(['food', 'travel', 'shopping']);
    expect(r.more).toBe(true);
  });

  it('compares with last month, and has no ring without an overall budget', () => {
    const r = homeSpending(txns, [], '2026-11', 'INR');
    expect(r.delta).toBe(300n); // 1100 now, 800 before
    expect(r.budget).toBeNull();
  });

  it('draws a ring only for the overall budget', () => {
    const cat = { id: 'b0', category: 'food', limit: 1n, currency: 'INR' } as PersonalBudget;
    const all = { id: 'b1', category: null, limit: 2200n, currency: 'INR' } as PersonalBudget;
    expect(homeSpending(txns, [cat], '2026-11', 'INR').budget).toBeNull();
    expect(homeSpending(txns, [cat, all], '2026-11', 'INR').budget).toEqual({
      limit: 2200n,
      percent: 50,
      over: 0n,
    });
  });

  it('says how far past the budget, not a percentage over 100', () => {
    const tight = { id: 'b2', category: null, limit: 300n, currency: 'INR' } as PersonalBudget;
    const b = homeSpending(txns, [tight], '2026-11', 'INR').budget;
    expect(b?.percent).toBe(367); // 1100 of 300
    expect(b?.over).toBe(800n);
  });

  it('has no delta when last month was unused', () => {
    expect(homeSpending([txns[0]!], [], '2026-11', 'INR').delta).toBeNull();
  });
});

describe('wholeAmount', () => {
  it('drops the paise from a headline amount', () => {
    expect(wholeAmount(11368738n, 'INR', 'en-IN')).toBe('₹1,13,687');
    expect(wholeAmount(2800n, 'USD', 'en-US')).toBe('$28');
  });
});
