import { describe, expect, it } from 'vitest';
import type { PersonalBudget, PersonalTxn } from '@waves/core';

import { advanceLeft } from '../src/lib/advanceLeftPure';
import { budgetsOverview } from '../src/lib/budgetsOverview';
import { loanTotals, matchesLoanFilter, repaid } from '../src/lib/loansSummary';
import { loanPaymentDefaults } from '../src/lib/loanPayment';
import { teamWorkingDays, wageStatus } from '../src/lib/wageStatusPure';

describe('repaid', () => {
  it('early payoff is 100%, overpayment is capped at the principal, untouched is 0%', () => {
    expect(repaid(1_000n, 0n)).toEqual({ amount: 1_000n, percent: 100 });
    expect(repaid(1_000n, -250n)).toEqual({ amount: 1_000n, percent: 100 });
    expect(repaid(1_000n, 1_000n)).toEqual({ amount: 0n, percent: 0 });
    expect(repaid(1_000n, 5_000n)).toEqual({ amount: 0n, percent: 0 });
  });
  it('percent floors (999 of 1000 is 99, never 100) and handles zero/negative principal', () => {
    expect(repaid(1_000n, 1n).percent).toBe(99);
    expect(repaid(3n, 2n).percent).toBe(33);
    expect(repaid(0n, 0n)).toEqual({ amount: 0n, percent: 0 });
    expect(repaid(-5n, 0n)).toEqual({ amount: 0n, percent: 0 });
  });
  it('stays exact above 2^53 (bigint, no float)', () => {
    const p = 9_007_199_254_740_993n;
    expect(repaid(p, p - 1n).amount).toBe(1n);
  });
});

describe('loanTotals / filter', () => {
  it('closed loans are ignored and an overpaid (negative) loan reduces the total', () => {
    const t = loanTotals([
      { direction: 'borrowed', left: 500n },
      { direction: 'borrowed', left: -100n },
      { direction: 'lent', left: 70n },
      { direction: 'lent', left: 999n, status: 'closed' },
    ]);
    expect(t).toMatchObject({ owe: 400n, owed: 70n, total: 470n });
    expect(t.counts).toEqual({ all: 3, owe: 2, owed: 1 });
  });
  it('empty list is all zeros; filter matches direction', () => {
    expect(loanTotals([]).total).toBe(0n);
    expect(matchesLoanFilter('borrowed', 'owe')).toBe(true);
    expect(matchesLoanFilter('lent', 'owe')).toBe(false);
    expect(matchesLoanFilter('lent', 'owed')).toBe(true);
    expect(matchesLoanFilter('lent', 'all')).toBe(true);
  });
});

describe('loanPaymentDefaults', () => {
  it('prefills the EMI only when above zero and survives junk', () => {
    expect(loanPaymentDefaults({ carried: { emiAmount: '1234500' } }).amount).toBe('1234500');
    expect(loanPaymentDefaults({ carried: { emiAmount: 0 } }).amount).toBeUndefined();
    expect(loanPaymentDefaults({ carried: { emiAmount: '-5' } }).amount).toBeUndefined();
    expect(loanPaymentDefaults({ carried: { emiAmount: 'abc' } }).amount).toBeUndefined();
    expect(loanPaymentDefaults({ carried: { emiAmount: 12.5 } }).amount).toBeUndefined();
    expect(loanPaymentDefaults({}).amount).toBeUndefined();
  });
});

const exp = (category: string, amount: bigint, currency = 'INR'): PersonalTxn =>
  ({
    id: `${category}${amount}${currency}`,
    kind: 'expense',
    amount,
    currency,
    category,
    note: null,
    date: '2026-11-10',
    loanId: null,
    recurringId: null,
  }) as PersonalTxn;
const cap = (
  id: string,
  category: string | null,
  limit: bigint,
  currency = 'INR',
): PersonalBudget => ({ id, category, limit, currency }) as PersonalBudget;

describe('budgetsOverview edges', () => {
  it('no budgets in the currency is null; other currencies never add in', () => {
    expect(budgetsOverview([cap('1', 'food', 100n, 'USD')], [], '2026-11', 'INR')).toBeNull();
    const o = budgetsOverview(
      [cap('1', 'food', 100n), cap('2', 'food', 9_999n, 'USD')],
      [exp('food', 40n), exp('food', 9_000n, 'USD')],
      '2026-11',
      'INR',
    )!;
    expect([o.spent, o.limit, o.percent]).toEqual([40n, 100n, 40]);
  });
  it('percent rounds to nearest and is unclamped; exactly at cap is not over', () => {
    expect(budgetsOverview([cap('1', null, 3n)], [exp('x', 1n)], '2026-11', 'INR')!.percent).toBe(
      33,
    );
    expect(budgetsOverview([cap('1', null, 3n)], [exp('x', 2n)], '2026-11', 'INR')!.percent).toBe(
      67,
    );
    const at = budgetsOverview([cap('1', null, 100n)], [exp('x', 100n)], '2026-11', 'INR')!;
    expect([at.over, at.remaining]).toEqual([false, 0n]);
    expect(
      budgetsOverview([cap('1', null, 100n)], [exp('x', 250n)], '2026-11', 'INR')!.percent,
    ).toBe(250);
  });
  it('zero cap gives 0% and over when anything is spent; JPY and BHD exact', () => {
    const z = budgetsOverview([cap('1', null, 0n)], [exp('x', 5n)], '2026-11', 'INR')!;
    expect([z.percent, z.over]).toEqual([0, true]);
    const j = budgetsOverview(
      [cap('1', null, 50_000n, 'JPY')],
      [exp('x', 50_001n, 'JPY')],
      '2026-11',
      'JPY',
    )!;
    expect([j.remaining, j.over]).toEqual([-1n, true]);
    const b = budgetsOverview(
      [cap('1', 'food', 1_500n, 'BHD')],
      [exp('food', 1_499n, 'BHD')],
      '2026-11',
      'BHD',
    )!;
    expect([b.remaining, b.over]).toEqual([1n, false]);
  });
  it('an overall cap wins over category caps (no double counting)', () => {
    const o = budgetsOverview(
      [cap('1', null, 1_000n), cap('2', 'food', 300n)],
      [exp('food', 200n), exp('fuel', 100n)],
      '2026-11',
      'INR',
    )!;
    expect([o.spent, o.limit]).toEqual([300n, 1_000n]);
  });
});

describe('advanceLeft', () => {
  it('exact recovery is 0, over-recovery floors at 0, nothing taken leaves it all', () => {
    expect(advanceLeft(1_000n, 600n, 400n)).toBe(0n);
    expect(advanceLeft(1_000n, 0n, 0n)).toBe(1_000n);
    expect(advanceLeft(0n, 0n, 0n)).toBe(0n);
    expect(advanceLeft(1n, 0n, 2n)).toBe(0n);
  });
});

describe('wage status / working days boundaries', () => {
  const approved = (s: string, e: string) => ({
    memberId: 'a',
    startDay: s,
    endDay: e,
    status: 'approved' as const,
  });
  it('leave touching only the first or last day of the period counts; one day outside does not', () => {
    expect(
      wageStatus('a', '3', [approved('2026-10-20', '2026-11-01')], '2026-11-01', '2026-11-07'),
    ).toBe('leave');
    expect(
      wageStatus('a', '3', [approved('2026-11-07', '2026-11-20')], '2026-11-01', '2026-11-07'),
    ).toBe('leave');
    expect(
      wageStatus('a', '3', [approved('2026-11-08', '2026-11-20')], '2026-11-01', '2026-11-07'),
    ).toBe('present');
    expect(
      wageStatus('a', '3', [approved('2026-10-01', '2026-10-31')], '2026-11-01', '2026-11-07'),
    ).toBe('present');
  });
  it('whitespace and 0.0 worked days read as absent; half a day is present', () => {
    expect(wageStatus('a', '  ', [], 's', 'e')).toBe('absent');
    expect(wageStatus('a', '0.0', [], 's', 'e')).toBe('absent');
    expect(wageStatus('a', '0.5', [], 's', 'e')).toBe('present');
  });
  it('teamWorkingDays counts distinct days inclusive of both ends, half counts, absent does not', () => {
    const m = (memberId: string, day: string, status: 'present' | 'half' | 'absent') => ({
      memberId,
      day,
      status,
    });
    const ids = new Set(['a', 'b']);
    const marks = [
      m('a', '2026-11-01', 'present'),
      m('b', '2026-11-01', 'half'),
      m('a', '2026-11-07', 'half'),
      m('a', '2026-11-08', 'present'),
      m('b', '2026-11-03', 'absent'),
      m('z', '2026-11-04', 'present'),
    ];
    expect(teamWorkingDays(marks, ids, '2026-11-01', '2026-11-07')).toBe(2);
    expect(teamWorkingDays([], ids, '2026-11-01', '2026-11-07')).toBe(0);
  });
});
