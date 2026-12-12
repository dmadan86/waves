import { describe, expect, it } from 'vitest';
import {
  calcInstalment,
  instalmentCount,
  loanSchedule,
  loanSummary,
  loanTermsOf,
  loanPaidCount,
  type LoanTerms,
} from '../src/personal/loanTerms';

const terms = (over: Partial<LoanTerms> = {}): LoanTerms => ({
  rateBps: 900,
  tenureMonths: 240,
  frequency: 'monthly',
  instalment: 899726n,
  startDate: '2026-01-15',
  ...over,
});

describe('loan terms maths', () => {
  it('calculates the standard 20 year monthly example and closes the schedule', () => {
    const principal = 100000000n;
    const amount = calcInstalment(principal, 900, 240, 'monthly');
    const i = 0.09 / 12;
    const expected = BigInt(
      Math.floor((Number(principal) * i * (1 + i) ** 240) / ((1 + i) ** 240 - 1) + 0.5),
    );
    expect(amount).toBe(expected);
    expect(amount).toBe(899726n);
    const rows = loanSchedule(principal, terms({ instalment: amount }));
    expect(rows).toHaveLength(240);
    expect(rows.at(-1)?.balance).toBe(0n);
    expect(rows.reduce((sum, row) => sum + row.principalPart, 0n)).toBe(principal);
  });

  it('calculates and schedules flat interest with an exact total', () => {
    const principal = 10000000n;
    const amount = calcInstalment(principal, 1000, 12, 'monthly', 'flat');
    expect(amount).toBe(916667n);
    const rows = loanSchedule(
      principal,
      terms({ rateBps: 1000, tenureMonths: 12, instalment: amount, interestType: 'flat' }),
    );
    expect(rows).toHaveLength(12);
    expect(rows.at(-1)?.balance).toBe(0n);
    expect(rows.reduce((sum, row) => sum + row.interest, 0n)).toBe(1000000n);
    expect(rows.every((row) => row.principalPart >= 0n)).toBe(true);
  });

  it('derives bank loan terms and uses a carried instalment when present', () => {
    const base = {
      id: 'loan-1',
      direction: 'borrowed' as const,
      counterpart: 'Bank',
      principal: 10000000n,
      currency: 'INR' as const,
      note: null,
      startDate: '2026-01-01',
      status: 'active' as const,
      kind: 'bank' as const,
      tenureMonths: 12,
      rateBps: 1000,
    };
    expect(loanTermsOf({ ...base, kind: 'friend' })).toBeNull();
    expect(loanTermsOf({ ...base, carried: { emiAmount: '123456' } })?.instalment).toBe(123456n);
    expect(loanTermsOf(base)?.instalment).toBe(calcInstalment(10000000n, 1000, 12, 'monthly'));
    expect(loanTermsOf({ ...base, tenureMonths: 0 })).toBeNull();
  });

  it('counts transactions linked to the loan', () => {
    expect(
      loanPaidCount('loan-1', [
        { loanId: 'loan-1' },
        { loanId: null },
        {},
        { loanId: 'loan-2' },
        { loanId: 'loan-1' },
      ]),
    ).toBe(2);
  });

  it.each([
    ['quarterly', 60, 20, '2026-04-15', '2026-07-15'],
    ['halfyearly', 36, 6, '2026-07-15', '2027-01-15'],
    ['yearly', 36, 3, '2027-01-15', '2028-01-15'],
  ] as const)(
    '%s cadence uses anchored period dates',
    (frequency, tenureMonths, count, first, second) => {
      expect(instalmentCount(tenureMonths, frequency)).toBe(count);
      const principal = BigInt(count * 10000);
      const rows = loanSchedule(
        principal,
        terms({ frequency, tenureMonths, rateBps: 0, instalment: 10000n }),
      );
      expect(rows).toHaveLength(count);
      expect(rows[0]?.date).toBe(first);
      expect(rows[1]?.date).toBe(second);
    },
  );

  it('splits zero interest evenly and adjusts the final odd remainder', () => {
    const rows = loanSchedule(120000n, terms({ rateBps: 0, tenureMonths: 12, instalment: 10000n }));
    expect(rows.every((row) => row.interest === 0n)).toBe(true);
    expect(rows.reduce((sum, row) => sum + row.interest, 0n)).toBe(0n);
    expect(
      loanSchedule(120001n, terms({ rateBps: 0, tenureMonths: 12, instalment: 10000n })).at(-1)
        ?.balance,
    ).toBe(0n);
  });

  it('ends early for a larger override and closes within count for a smaller one', () => {
    const large = loanSchedule(
      100000n,
      terms({ tenureMonths: 12, rateBps: 0, instalment: 50000n }),
    );
    expect(large).toHaveLength(2);
    expect(large.at(-1)?.balance).toBe(0n);
    const small = loanSchedule(120000n, terms({ tenureMonths: 12, rateBps: 0, instalment: 1n }));
    expect(small).toHaveLength(12);
    expect(small.at(-1)?.payment).toBeGreaterThan(1n);
    expect(small.at(-1)?.balance).toBe(0n);
  });

  it('preserves exact principal and nonnegative balances in minor units', () => {
    for (const principal of [100000n, 100001n]) {
      const rows = loanSchedule(
        principal,
        terms({ rateBps: 0, tenureMonths: 7, instalment: 14286n }),
      );
      expect(rows.reduce((sum, row) => sum + row.principalPart, 0n)).toBe(principal);
      expect(rows.at(-1)?.balance).toBe(0n);
      expect(
        rows.every((row) => row.balance >= 0n && row.payment === row.interest + row.principalPart),
      ).toBe(true);
    }
  });

  it('summarizes unpaid, partly paid, and fully paid schedules', () => {
    const principal = 120000n;
    const t = terms({ rateBps: 0, tenureMonths: 12, instalment: 10000n });
    const rows = loanSchedule(principal, t);
    expect(loanSummary(principal, t, 0)).toMatchObject({
      balance: principal,
      left: 12,
      next: rows[0],
      totalInterest: 0n,
    });
    expect(loanSummary(principal, t, 5)).toMatchObject({ balance: 70000n, left: 7, next: rows[5] });
    expect(loanSummary(principal, t, 99)).toMatchObject({
      balance: 0n,
      left: 0,
      next: null,
      totalInterest: 0n,
    });
  });

  it('returns empty or zero results for invalid inputs', () => {
    expect(instalmentCount(0, 'monthly')).toBe(0);
    expect(instalmentCount(Number.NaN, 'monthly')).toBe(0);
    expect(calcInstalment(100n, 0, 0, 'monthly')).toBe(0n);
    expect(loanSchedule(0n, terms())).toEqual([]);
    expect(loanSchedule(100n, terms({ instalment: 0n }))).toEqual([]);
    expect(loanSchedule(100n, terms({ startDate: '2026-02-30' }))).toEqual([]);
  });

  it('clamps month ends from the original start date without drifting', () => {
    const rows = loanSchedule(
      300n,
      terms({ startDate: '2026-01-31', rateBps: 0, tenureMonths: 3, instalment: 100n }),
    );
    expect(rows.map((row) => row.date)).toEqual(['2026-02-28', '2026-03-31', '2026-04-30']);
  });
});
