import { describe, expect, it } from 'vitest';
import {
  loanSchedule,
  loanScheduleWithEvents,
  loanTermsOf,
  myShare,
  payoffPlan,
  type LoanTerms,
} from '../src/personal/loanTerms';

const base: LoanTerms = {
  rateBps: 1200,
  tenureMonths: 12,
  frequency: 'monthly',
  instalment: 88849n,
  startDate: '2026-01-01',
};
const interest = (rows: ReturnType<typeof loanSchedule>) =>
  rows.reduce((sum, row) => sum + row.interest, 0n);

describe('loan events and planning', () => {
  it('keeps no-event schedules identical', () => {
    expect(loanScheduleWithEvents(1000000n, base, [])).toEqual(loanSchedule(1000000n, base));
  });

  it('prepayment in tenure mode keeps payment and shortens the schedule', () => {
    const plain = loanSchedule(1000000n, base);
    const rows = loanScheduleWithEvents(1000000n, base, [
      { id: 'p', type: 'prepay', date: '2026-04-01', amount: 250000n, mode: 'tenure' },
    ]);
    expect(rows.at(-1)?.balance).toBe(0n);
    expect(rows.length).toBeLessThan(plain.length);
    expect(rows.slice(0, 3).map((x) => x.payment)).toEqual(plain.slice(0, 3).map((x) => x.payment));
    expect(interest(rows)).toBeLessThan(interest(plain));
  });

  it('prepayment in emi mode keeps the remaining tenure and lowers instalments', () => {
    const plain = loanSchedule(1000000n, base);
    const rows = loanScheduleWithEvents(1000000n, base, [
      { id: 'p', type: 'prepay', date: '2026-04-01', amount: 250000n, mode: 'emi' },
    ]);
    expect(rows).toHaveLength(plain.length);
    expect(rows.at(-1)?.balance).toBe(0n);
    expect(rows[3]!.payment).toBeLessThan(plain[3]!.payment);
    expect(interest(rows)).toBeLessThan(interest(plain));
  });

  it('applies rate changes under emi and tenure rules', () => {
    const emi = loanScheduleWithEvents(1000000n, base, [
      { id: 'r', type: 'rate', date: '2026-04-01', rateBps: 2400, mode: 'emi' },
    ]);
    const tenure = loanScheduleWithEvents(1000000n, base, [
      { id: 'r', type: 'rate', date: '2026-04-01', rateBps: 2400, mode: 'tenure' },
    ]);
    expect(emi[3]!.payment).toBeGreaterThan(base.instalment);
    expect(tenure[3]!.payment).toBe(base.instalment);
    expect(emi.at(-1)?.balance).toBe(0n);
    expect(tenure.at(-1)?.balance).toBe(0n);
  });

  it('clears the loan on an oversized prepayment', () => {
    const rows = loanScheduleWithEvents(1000000n, base, [
      { id: 'p', type: 'prepay', date: '2026-02-01', amount: 5000000n, mode: 'tenure' },
    ]);
    expect(rows.at(-1)?.balance).toBe(0n);
    expect(rows).toHaveLength(1);
  });

  it('schedules a gold bullet as a single end-of-tenure payment', () => {
    const rows = loanSchedule(10000000n, {
      ...base,
      rateBps: 1200,
      tenureMonths: 12,
      bullet: true,
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      payment: 11200000n,
      interest: 1200000n,
      principalPart: 10000000n,
      balance: 0n,
    });
    const loan = {
      id: 'b',
      direction: 'borrowed' as const,
      counterpart: 'Bank',
      principal: 10000000n,
      currency: 'INR' as const,
      note: null,
      startDate: '2026-01-01',
      status: 'active' as const,
      kind: 'bank' as const,
      tenureMonths: 12,
      rateBps: 1200,
      repayment: 'atEnd' as const,
    };
    expect(loanTermsOf(loan)?.bullet).toBe(true);
    expect(loanTermsOf(loan)?.instalment).toBe(11200000n);
  });

  it('calculates the borrower share after the co-borrower share', () => {
    expect(myShare(100000n, 30)).toBe(70000n);
    expect(myShare(100000n, 0)).toBe(100000n);
    expect(myShare(100000n, 100)).toBe(0n);
  });

  it('orders snowball and avalanche payoffs and gives avalanche no more interest', () => {
    const loans = [
      { id: 'small', balance: 100000n, rateBps: 500, instalment: 20000n },
      { id: 'middle', balance: 200000n, rateBps: 3000, instalment: 20000n },
      { id: 'large', balance: 400000n, rateBps: 1500, instalment: 20000n },
    ];
    const snow = payoffPlan(loans, 50000n, 'snowball');
    const ava = payoffPlan(loans, 50000n, 'avalanche');
    expect(snow.order).not.toEqual(ava.order);
    expect(ava.totalInterest).toBeLessThanOrEqual(snow.totalInterest);
    expect(
      payoffPlan(
        loans.map((x) => ({ ...x, instalment: 1000n })),
        0n,
        'avalanche',
      ).months,
    ).toBeGreaterThan(ava.months);
  });
});
