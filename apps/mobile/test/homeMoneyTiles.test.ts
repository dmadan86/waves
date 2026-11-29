import { describe, expect, it } from 'vitest';
import type { PersonalInvestment, PersonalTxn } from '@waves/core';

import { moneyFigures } from '../src/lib/homeMoneyTiles';

const txn = (o: Partial<PersonalTxn>): PersonalTxn =>
  ({
    id: 'x',
    kind: 'expense',
    amount: 100n,
    currency: 'INR',
    category: null,
    note: null,
    date: '2026-11-02',
    loanId: null,
    recurringId: null,
    ...o,
  }) as PersonalTxn;
const inv = (o: Partial<PersonalInvestment>): PersonalInvestment =>
  ({
    id: 'i',
    type: 'mutual_fund',
    name: 'A',
    currency: 'INR',
    openingInvested: 1000n,
    openingAsOf: null,
    currentValue: 1100n,
    valueAsOf: null,
    maturityDate: null,
    status: 'active',
    note: null,
    ...o,
  }) as PersonalInvestment;

describe('moneyFigures', () => {
  it('is all empty with no data', () => {
    expect(moneyFigures([], [], '2026-11', 'INR')).toEqual({
      savedThisMonth: null,
      invested: null,
      cashSpent: null,
    });
  });
  it('saved = income - spend, only with income', () => {
    const r = moneyFigures(
      [txn({ kind: 'income', amount: 1000n }), txn({ amount: 300n })],
      [],
      '2026-11',
      'INR',
    );
    expect(r.savedThisMonth).toBe(700n);
    expect(moneyFigures([txn({})], [], '2026-11', 'INR').savedThisMonth).toBeNull();
  });
  it('cash counts this month cash expenses only', () => {
    const r = moneyFigures(
      [
        txn({ paymentMethod: 'cash', amount: 50n }),
        txn({ paymentMethod: 'card' }),
        txn({ paymentMethod: 'cash', date: '2026-10-30' }),
        txn({ paymentMethod: 'cash', kind: 'income' }),
      ],
      [],
      '2026-11',
      'INR',
    );
    expect(r.cashSpent).toBe(50n);
  });
  it('investments: value and gain, no gain when a value is missing', () => {
    expect(moneyFigures([], [inv({})], '2026-11', 'INR').invested).toEqual({
      value: 1100n,
      gainPercent: 10,
    });
    const r = moneyFigures([], [inv({}), inv({ id: 'j', currentValue: null })], '2026-11', 'INR');
    expect(r.invested).toEqual({ value: 2100n, gainPercent: null });
    expect(
      moneyFigures([], [inv({ status: 'closed' as never })], '2026-11', 'INR').invested,
    ).toBeNull();
  });
});
