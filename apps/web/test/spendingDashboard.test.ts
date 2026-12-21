import { describe, expect, it } from 'vitest';
import type { PersonalTxn } from '@waves/core';
import {
  allocation,
  alignedSeries,
  biggestSpendOn,
  compare,
  cumulativeSeries,
  dailyLimit,
  incomeIn,
  lastSevenDays,
  noSpendDays,
  periodRange,
  previousRange,
  spentIn,
} from '../src/lib/spendingDashboard';

const txn = (
  id: string,
  date: string,
  amount: bigint,
  kind: 'expense' | 'income' = 'expense',
  currency = 'INR',
  category: string | null = 'food',
): PersonalTxn => ({
  id,
  date,
  amount,
  kind,
  currency: currency as PersonalTxn['currency'],
  category,
  note: null,
  loanId: null,
  recurringId: null,
});
const day = (date: string) => ({ start: date, end: date, days: 1 });

describe('period ranges', () => {
  it('covers calendar month, quarter, year and leap February', () => {
    expect(periodRange('2024-02-10', 'month')).toEqual({
      start: '2024-02-01',
      end: '2024-02-29',
      days: 29,
    });
    expect(periodRange('2024-05-01', 'quarter')).toEqual({
      start: '2024-04-01',
      end: '2024-06-30',
      days: 91,
    });
    expect(periodRange('2024-12-31', 'year')).toEqual({
      start: '2024-01-01',
      end: '2024-12-31',
      days: 366,
    });
  });
  it('gets previous calendar period across a year boundary', () => {
    expect(previousRange(periodRange('2025-01-10', 'month'))).toEqual({
      start: '2024-12-01',
      end: '2024-12-31',
      days: 31,
    });
    expect(previousRange(periodRange('2025-02-10', 'quarter'))).toEqual({
      start: '2024-10-01',
      end: '2024-12-31',
      days: 92,
    });
    expect(previousRange(periodRange('2025-01-10', 'year')).start).toBe('2024-01-01');
  });
});

it('filters currency, investment categories, and separates expense from income', () => {
  const rows = [
    txn('a', '2025-01-02', 100n),
    txn('b', '2025-01-03', 50n, 'income'),
    txn('c', '2025-01-03', 90n, 'expense', 'USD'),
    txn('d', '2025-01-03', 70n, 'expense', 'INR', 'inv.stock'),
  ];
  expect(spentIn(rows, periodRange('2025-01-10', 'month'), 'INR' as PersonalTxn['currency'])).toBe(
    100n,
  );
  expect(incomeIn(rows, periodRange('2025-01-10', 'month'), 'INR' as PersonalTxn['currency'])).toBe(
    50n,
  );
});
it('compares zero and signed deltas with integer rounded percentages', () => {
  expect(compare(0n, 0n)).toEqual({ direction: 'none', percent: null, delta: 0n });
  expect(compare(3n, 2n)).toEqual({ direction: 'up', percent: 50, delta: 1n });
  expect(compare(1n, 2n)).toEqual({ direction: 'down', percent: -50, delta: -1n });
  expect(compare(2n, 2n).direction).toBe('same');
});
it('returns cumulative daily values and aligned period series', () => {
  const rows = [txn('a', '2025-01-01', 2n), txn('b', '2025-01-03', 3n)];
  expect(
    cumulativeSeries(
      rows,
      { start: '2025-01-01', end: '2025-01-31', days: 31 },
      'INR' as PersonalTxn['currency'],
      '2025-01-03',
    ).map((x) => [x.total, x.delta]),
  ).toEqual([
    [2n, 2n],
    [2n, 0n],
    [5n, 3n],
  ]);
  expect(
    alignedSeries(rows, '2025-01-03', 'month', 'INR' as PersonalTxn['currency']).current,
  ).toHaveLength(3);
});
it('finds the largest daily spend and emits seven weekday indexed days', () => {
  const rows = [txn('small', '2025-01-05', 4n), txn('large', '2025-01-05', 9n)];
  expect(biggestSpendOn(rows, '2025-01-05', 'INR' as PersonalTxn['currency'])?.id).toBe('large');
  expect(
    lastSevenDays(rows, '2025-01-05', 'INR' as PersonalTxn['currency']).map((x) => x.date),
  ).toEqual([
    '2024-12-30',
    '2024-12-31',
    '2025-01-01',
    '2025-01-02',
    '2025-01-03',
    '2025-01-04',
    '2025-01-05',
  ]);
});
it('counts only tracked no-spend days and assigns tercile levels', () => {
  expect(noSpendDays([], '2025-01-07', 'INR' as PersonalTxn['currency'], 1).noSpend).toBe(0);
  const rows = [
    txn('a', '2025-01-02', 10n),
    txn('b', '2025-01-04', 20n),
    txn('c', '2025-01-06', 30n),
  ];
  const result = noSpendDays(rows, '2025-01-07', 'INR' as PersonalTxn['currency'], 1);
  expect(result.noSpend).toBe(3);
  expect(result.cells.map((x) => x.level)).toEqual([0, 1, 0, 2, 0, 3, 0]);
  expect(
    noSpendDays(
      [txn('a', '2025-01-02', 5n), txn('b', '2025-01-03', 5n)],
      '2025-01-07',
      'INR' as PersonalTxn['currency'],
      1,
    )
      .cells.filter((x) => x.spent)
      .every((x) => x.level === 2),
  ).toBe(true);
});
it('folds allocation categories and reports overspending', () => {
  const rows = Array.from({ length: 7 }, (_, i) =>
    txn(String(i), '2025-01-02', 10n, 'expense', 'INR', `c${i}`),
  );
  rows.push(txn('income', '2025-01-02', 20n, 'income'));
  const result = allocation(
    rows,
    periodRange('2025-01-15', 'month'),
    'INR' as PersonalTxn['currency'],
  );
  expect(result.parts).toHaveLength(6);
  expect(result.parts[5]).toEqual({ category: 'other', amount: 20n });
  expect([result.saved, result.overspent, result.savedPercent]).toEqual([0n, 50n, 0]);
  expect(
    allocation([], day('2025-01-01'), 'INR' as PersonalTxn['currency']).savedPercent,
  ).toBeNull();
});
it('floors daily budget and returns null for invalid input', () => {
  expect(dailyLimit(100n, 31)).toBe(3n);
  expect(dailyLimit(null, 30)).toBeNull();
  expect(dailyLimit(10n, 0)).toBeNull();
});
