import { describe, expect, it } from 'vitest';
import type { PersonalTxn } from '@waves/core';

import { chooseAskChips } from '../src/lib/askChips';

let n = 0;
const tx = (date: string, amount: number, category: string): PersonalTxn =>
  ({
    id: `t${n++}`,
    kind: 'expense',
    amount: BigInt(amount),
    currency: 'INR',
    category,
    note: null,
    date,
    loanId: null,
    recurringId: null,
  }) as PersonalTxn;

const base = { currency: 'INR', today: '2026-12-10' };

describe('chooseAskChips', () => {
  it('shows nothing with fewer than 3 entries this month', () => {
    const txns = [tx('2026-12-01', 100, 'food'), tx('2026-12-02', 100, 'food')];
    expect(chooseAskChips({ ...base, txns, hasRepeating: true })).toEqual([]);
  });

  it('adds the category up more than 15% and the repeating chip', () => {
    const txns = [
      tx('2026-11-05', 1000, 'food'),
      tx('2026-11-06', 1000, 'travel'),
      tx('2026-12-01', 1300, 'food'),
      tx('2026-12-02', 1000, 'travel'),
      tx('2026-12-03', 50, 'other'),
    ];
    expect(chooseAskChips({ ...base, txns, hasRepeating: true })).toEqual([
      { kind: 'up', category: 'food', pct: 30 },
      { kind: 'where' },
      { kind: 'subs' },
      { kind: 'biggest' },
      { kind: 'month' },
      { kind: 'owed' },
    ]);
  });

  it('skips the up chip at 15%, subs without repeats and owed in a shared space', () => {
    const txns = [
      tx('2026-11-05', 1000, 'food'),
      tx('2026-12-01', 1150, 'food'),
      tx('2026-12-02', 5, 'other'),
      tx('2026-12-03', 5, 'other'),
    ];
    expect(chooseAskChips({ ...base, txns, hasRepeating: false, shared: true })).toEqual([
      { kind: 'where' },
      { kind: 'biggest' },
      { kind: 'month' },
    ]);
  });
});
