import { describe, expect, it } from 'vitest';

import { monthlyTotals, subscriptionRows } from '../src/lib/subscriptions';
import type { PersonalTxn } from '@waves/core';

function txn(id: string, date: string, overrides: Partial<PersonalTxn> = {}): PersonalTxn {
  return {
    id,
    kind: 'expense',
    amount: 1299n,
    currency: 'USD',
    category: null,
    note: ' Netflix ',
    date,
    loanId: null,
    recurringId: null,
    ...overrides,
  };
}

const options = { today: '2025-04-01', dismissed: new Set<string>() };

describe('subscriptionRows', () => {
  it('finds a three month Netflix series with its next date and monthly value', () => {
    const rows = subscriptionRows(
      [txn('jan', '2025-01-15'), txn('feb', '2025-02-15'), txn('mar', '2025-03-15')],
      options,
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      name: 'Netflix',
      amount: 1299n,
      cadence: 'monthly',
      interval: 1,
      nextDate: '2025-04-15',
      lastDate: '2025-03-15',
      monthly: 1299n,
      confidence: 'high',
    });
  });

  it('removes dismissed candidates', () => {
    const rows = subscriptionRows(
      [txn('jan', '2025-01-15'), txn('feb', '2025-02-15'), txn('mar', '2025-03-15')],
      options,
    );
    expect(
      subscriptionRows(
        [txn('jan', '2025-01-15'), txn('feb', '2025-02-15'), txn('mar', '2025-03-15')],
        { ...options, dismissed: new Set([rows[0]!.key]) },
      ),
    ).toEqual([]);
  });

  it('ignores income, loan repayments, tracked recurring entries, and missing notes', () => {
    const rows = subscriptionRows(
      [
        txn('income-1', '2025-01-15', { kind: 'income' }),
        txn('income-2', '2025-02-15', { kind: 'income' }),
        txn('income-3', '2025-03-15', { kind: 'income' }),
        txn('loan-1', '2025-01-15', { loanId: 'loan' }),
        txn('loan-2', '2025-02-15', { loanId: 'loan' }),
        txn('loan-3', '2025-03-15', { loanId: 'loan' }),
        txn('tracked-1', '2025-01-15', { recurringId: 'rule' }),
        txn('tracked-2', '2025-02-15', { recurringId: 'rule' }),
        txn('tracked-3', '2025-03-15', { recurringId: 'rule' }),
        txn('blank-1', '2025-01-15', { note: null }),
        txn('blank-2', '2025-02-15', { note: '   ' }),
        txn('blank-3', '2025-03-15', { note: null }),
      ],
      options,
    );
    expect(rows).toEqual([]);
  });

  it('keeps monthly totals separate by currency and orders largest first', () => {
    const rows = [
      { key: 'usd1', name: 'A', monthly: 100n, currency: 'USD' },
      { key: 'usd2', name: 'B', monthly: 50n, currency: 'USD' },
      { key: 'eur', name: 'C', monthly: 200n, currency: 'EUR' },
    ] as unknown as Parameters<typeof monthlyTotals>[0];
    expect(monthlyTotals(rows)).toEqual([
      { currency: 'EUR', total: 200n },
      { currency: 'USD', total: 150n },
    ]);
  });
});
