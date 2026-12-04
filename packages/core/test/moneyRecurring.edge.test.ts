/**
 * Edge cases for recurring dates, budgets, loans and company wages/advances:
 * month-end clamping, leap years, zero/negative inputs, 0- and 3-decimal
 * currencies, overpayment and early payoff. Complements the older per-feature
 * suites; nothing here repeats what they already pin.
 */
import { describe, expect, it } from 'vitest';

import {
  addToDate,
  dayDelta,
  latestDueOccurrence,
  loanOutstanding,
  nextOnGrid,
  nextOccurrence,
  personalBudgetProgress,
  recentMonths,
  recurringCatchUp,
  skipOverdueOccurrences,
  stepOccurrence,
  worstOverBudget,
  type PersonalBudget,
  type PersonalLoan,
  type PersonalRecurring,
  type PersonalTxn,
} from '../src/personal/index.js';
import {
  allowanceAmount,
  buildWageRun,
  outstandingAdvance,
  wageLine,
  wagePaidInPeriod,
  wageRunTotals,
  wageSiteSplit,
  type CompanyEntry,
} from '../src/company/index.js';

const rule = (over: Partial<PersonalRecurring> = {}): PersonalRecurring => ({
  id: 'r1',
  txnKind: 'expense',
  amount: 1000n,
  currency: 'INR',
  category: 'bills',
  note: null,
  cadence: 'monthly',
  interval: 1,
  secondDay: null,
  anchorDate: '2026-01-31',
  nextDate: '2026-01-31',
  endDate: null,
  autoPost: true,
  active: true,
  ...over,
});

describe('addToDate month-end and leap years', () => {
  it('clamps Jan 31 to Feb 28 / Feb 29 and handles year roll', () => {
    expect(addToDate('2026-01-31', 'monthly', 1)).toBe('2026-02-28');
    expect(addToDate('2028-01-31', 'monthly', 1)).toBe('2028-02-29');
    expect(addToDate('2026-11-30', 'monthly', 3)).toBe('2027-02-28');
    expect(addToDate('2026-12-31', 'monthly', 2)).toBe('2027-02-28');
    expect(addToDate('2026-12-31', 'monthly', 12)).toBe('2027-12-31');
  });
  it('yearly Feb 29 lands on Feb 28 in a common year, 1900 is not leap, 2000 is', () => {
    expect(addToDate('2028-02-29', 'yearly', 1)).toBe('2029-02-28');
    expect(addToDate('2028-02-29', 'yearly', 4)).toBe('2032-02-29');
    expect(addToDate('1896-02-29', 'yearly', 4)).toBe('1900-02-28');
    expect(addToDate('1996-02-29', 'yearly', 4)).toBe('2000-02-29');
  });
  it('weekly crosses month, year and leap day exactly', () => {
    expect(addToDate('2028-02-25', 'weekly', 1)).toBe('2028-03-03');
    expect(addToDate('2026-12-28', 'weekly', 1)).toBe('2027-01-04');
    expect(addToDate('2026-03-01', 'weekly', 2)).toBe('2026-03-15');
  });
  it('treats zero, negative and fractional intervals as safe steps and ignores bad dates', () => {
    expect(addToDate('2026-01-10', 'monthly', 0)).toBe('2026-02-10');
    expect(addToDate('2026-01-10', 'monthly', -3)).toBe('2026-02-10');
    expect(addToDate('2026-01-10', 'monthly', 2.9)).toBe('2026-03-10');
    expect(addToDate('2026-02-30', 'monthly', 1)).toBe('2026-02-30');
    expect(addToDate('not-a-date', 'weekly', 1)).toBe('not-a-date');
  });
});

describe('stepOccurrence remembers the anchor day', () => {
  it('a 31st rule goes 31, 28, 31, 30, 31', () => {
    const r = rule();
    const seen = ['2026-01-31'];
    for (let i = 0; i < 4; i += 1) seen.push(stepOccurrence(r, seen[seen.length - 1]!));
    expect(seen).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31']);
  });
  it('a Feb 29 yearly rule returns to Feb 29 in the next leap year', () => {
    const r = rule({ cadence: 'yearly', anchorDate: '2028-02-29', nextDate: '2028-02-29' });
    const a = stepOccurrence(r, '2028-02-29');
    const b = stepOccurrence(r, a);
    const c = stepOccurrence(r, b);
    const d = stepOccurrence(r, c);
    expect([a, b, c, d]).toEqual(['2029-02-28', '2030-02-28', '2031-02-28', '2032-02-29']);
  });
  it('an every-5-months rule from Aug 31 stays on grid across the year end', () => {
    const r = rule({ interval: 5, anchorDate: '2026-08-31', nextDate: '2026-08-31' });
    expect(stepOccurrence(r, '2026-08-31')).toBe('2027-01-31');
    expect(stepOccurrence(r, '2027-01-31')).toBe('2027-06-30');
    expect(stepOccurrence(r, '2027-06-30')).toBe('2027-11-30');
  });
  it('twice a month on the 15th and 31st: February uses 28/29, always strictly increasing', () => {
    const r = rule({ cadence: 'semimonthly', secondDay: 31, anchorDate: '2027-01-15' });
    let d = '2027-01-15';
    const seen: string[] = [];
    for (let i = 0; i < 6; i += 1) {
      const n = stepOccurrence(r, d);
      expect(n > d).toBe(true);
      seen.push(n);
      d = n;
    }
    expect(seen).toEqual([
      '2027-01-31',
      '2027-02-15',
      '2027-02-28',
      '2027-03-15',
      '2027-03-31',
      '2027-04-15',
    ]);
    const leap = rule({ cadence: 'semimonthly', secondDay: 31, anchorDate: '2028-02-15' });
    expect(stepOccurrence(leap, '2028-02-15')).toBe('2028-02-29');
  });
  it('twice a month works with the second day earlier than the anchor day', () => {
    const r = rule({ cadence: 'semimonthly', secondDay: 1, anchorDate: '2026-12-16' });
    expect(stepOccurrence(r, '2026-12-16')).toBe('2027-01-01');
    expect(stepOccurrence(r, '2027-01-01')).toBe('2027-01-16');
  });
  it('an off-grid next date steps from itself; a date before the anchor is not on grid', () => {
    expect(nextOnGrid(rule(), '2026-02-15')).toBe('2026-02-28');
    expect(nextOnGrid(rule(), '2025-12-31')).toBeNull();
    expect(nextOnGrid(rule(), '2026-02-15', true)).toBeNull();
    expect(stepOccurrence(rule(), '2026-02-15')).toBe('2026-03-15');
  });
});

describe('catch-up, resume and the occurrence cap', () => {
  it('owes every month since the app was last opened, then lands past today', () => {
    const r = rule({ nextDate: '2026-01-31' });
    const c = recurringCatchUp(r, '2026-04-30');
    expect(c.dates).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
    expect(c.nextDate).toBe('2026-05-31');
  });
  it('is empty when next is tomorrow, and stops at the end date', () => {
    expect(recurringCatchUp(rule({ nextDate: '2026-02-01' }), '2026-01-31').dates).toEqual([]);
    const c = recurringCatchUp(rule({ endDate: '2026-03-01' }), '2026-12-31');
    expect(c.dates).toEqual(['2026-01-31', '2026-02-28']);
  });
  it('a far-past weekly anchor mints at most `cap` rows', () => {
    const c = recurringCatchUp(
      rule({ cadence: 'weekly', anchorDate: '2020-01-01', nextDate: '2020-01-01' }),
      '2026-11-30',
    );
    expect(c.dates).toHaveLength(60);
    expect(recurringCatchUp(rule({ nextDate: '2020-01-31' }), '2026-11-30', 3).dates).toHaveLength(
      3,
    );
  });
  it('skipOverdue and latestDue agree on the same grid', () => {
    const r = rule({ nextDate: '2026-01-31' });
    expect(skipOverdueOccurrences(r, '2026-04-15')).toBe('2026-04-30');
    expect(latestDueOccurrence(r, '2026-04-15')).toBe('2026-03-31');
    expect(latestDueOccurrence(r, '2026-01-30')).toBeNull();
    expect(skipOverdueOccurrences(r, '2026-01-30')).toBe('2026-01-31');
  });
});

describe('date helpers around timezone-sensitive boundaries', () => {
  it('dayDelta is a whole number across DST changes and leap days', () => {
    expect(dayDelta('2026-03-28', '2026-03-30')).toBe(2); // EU spring forward
    expect(dayDelta('2026-11-01', '2026-11-02')).toBe(1); // US fall back
    expect(dayDelta('2028-02-28', '2028-03-01')).toBe(2);
    expect(dayDelta('2026-12-31', '2026-01-01')).toBe(-364);
    expect(dayDelta('bad', '2026-01-01')).toBe(0);
  });
  it('nextOccurrence: today counts, 29 Feb falls back to 28 Feb and returns in leap year', () => {
    expect(nextOccurrence(29, 2, '2027-03-01')).toEqual({ date: '2028-02-29', inDays: 365 });
    expect(nextOccurrence(29, 2, '2027-02-28')).toEqual({ date: '2027-02-28', inDays: 0 });
    expect(nextOccurrence(31, 12, '2026-12-31')).toEqual({ date: '2026-12-31', inDays: 0 });
    expect(nextOccurrence(1, 1, '2026-12-31')).toEqual({ date: '2027-01-01', inDays: 1 });
  });
  it('recentMonths rolls year boundaries and rejects bad counts', () => {
    expect(recentMonths('2027-01', 3)).toEqual(['2026-11', '2026-12', '2027-01']);
    expect(recentMonths('2026-13', 3)).toEqual(['2026-13']);
    expect(recentMonths('2026-05', 0)).toEqual(['2026-05']);
  });
});

const txn = (over: Partial<PersonalTxn> = {}): PersonalTxn => ({
  id: over.id ?? `t${Math.random()}`,
  kind: 'expense',
  amount: 100n,
  currency: 'INR',
  category: 'food',
  note: null,
  date: '2026-11-10',
  loanId: null,
  recurringId: null,
  ...over,
});
const budget = (over: Partial<PersonalBudget> = {}): PersonalBudget => ({
  id: 'b1',
  category: 'food',
  limit: 1000n,
  currency: 'INR',
  ...over,
});

describe('budget progress', () => {
  it('month boundaries are by calendar day, not by timestamp', () => {
    const t = [
      txn({ date: '2026-10-31', amount: 7n }),
      txn({ date: '2026-11-01', amount: 100n }),
      txn({ date: '2026-11-30', amount: 200n }),
      txn({ date: '2026-12-01', amount: 9n }),
    ];
    const p = personalBudgetProgress(budget(), t, '2026-11');
    expect(p.spent).toBe(300n);
    expect(p.remaining).toBe(700n);
    expect(p.ratio).toBeCloseTo(0.3);
  });
  it('exactly at the cap is not over; one minor unit past it is', () => {
    expect(personalBudgetProgress(budget(), [txn({ amount: 1000n })], '2026-11').remaining).toBe(
      0n,
    );
    expect(worstOverBudget([budget()], [txn({ amount: 1000n })], '2026-11', 'INR')).toBeNull();
    expect(worstOverBudget([budget()], [txn({ amount: 1001n })], '2026-11', 'INR')?.over).toBe(1n);
  });
  it('a zero cap has ratio 0 and any spend is over; no spend is not', () => {
    const z = budget({ limit: 0n });
    expect(personalBudgetProgress(z, [txn({ amount: 5n })], '2026-11')).toMatchObject({
      ratio: 0,
      remaining: -5n,
    });
    expect(worstOverBudget([z], [], '2026-11', 'INR')).toBeNull();
  });
  it('JPY (0 decimals) and BHD (3 decimals) keep exact minor units', () => {
    const jpy = budget({ currency: 'JPY', limit: 50_000n });
    const bhd = budget({ currency: 'BHD', limit: 12_345n });
    const t = [
      txn({ currency: 'JPY', amount: 50_001n }),
      txn({ currency: 'BHD', amount: 12_344n }),
      txn({ currency: 'INR', amount: 99_999n }),
    ];
    expect(personalBudgetProgress(jpy, t, '2026-11').remaining).toBe(-1n);
    expect(personalBudgetProgress(bhd, t, '2026-11').remaining).toBe(1n);
    expect(worstOverBudget([jpy, bhd], t, '2026-11', 'JPY')?.over).toBe(1n);
  });
  it('category cap ignores income, loan repayments, other categories and other months', () => {
    const t = [
      txn({ amount: 10n }),
      txn({ kind: 'income', amount: 500n }),
      txn({ loanId: 'L', amount: 500n }),
      txn({ category: 'travel', amount: 500n }),
    ];
    expect(personalBudgetProgress(budget(), t, '2026-11').spent).toBe(10n);
    expect(personalBudgetProgress(budget({ category: null }), t, '2026-11').spent).toBe(510n);
  });
  it('worst-over picks the largest overage, ties by id', () => {
    const a = budget({ id: 'a', category: 'food', limit: 10n });
    const b = budget({ id: 'b', category: 'travel', limit: 10n });
    const t = [txn({ amount: 30n }), txn({ category: 'travel', amount: 30n })];
    expect(worstOverBudget([b, a], t, '2026-11', 'INR')?.budget.id).toBe('a');
  });
});

describe('loan outstanding', () => {
  const loan: PersonalLoan = {
    id: 'L1',
    direction: 'borrowed',
    counterpart: 'Bank',
    principal: 1_000_000n,
    currency: 'INR',
    note: null,
    startDate: '2026-01-01',
    status: 'active',
  };
  const pay = (amount: bigint) => txn({ loanId: 'L1', amount, kind: 'expense' });
  it('EMIs reduce the balance exactly; early payoff reaches zero; overpay goes negative', () => {
    const emis = Array.from({ length: 4 }, () => pay(250_000n));
    expect(loanOutstanding(loan, emis.slice(0, 3))).toBe(250_000n);
    expect(loanOutstanding(loan, emis)).toBe(0n);
    expect(loanOutstanding(loan, [pay(1_000_000n)])).toBe(0n);
    expect(loanOutstanding(loan, [...emis, pay(1n)])).toBe(-1n);
  });
  it('zero principal and no repayments', () => {
    expect(loanOutstanding({ ...loan, principal: 0n }, [])).toBe(0n);
    expect(loanOutstanding(loan, [])).toBe(1_000_000n);
  });
  it('3-decimal and 0-decimal principals stay exact (no float drift)', () => {
    const bhd = { ...loan, currency: 'BHD' as const, principal: 1_000n };
    expect(loanOutstanding(bhd, [pay(333n), pay(333n), pay(333n)])).toBe(1n);
    const jpy = { ...loan, currency: 'JPY' as const, principal: 9_007_199_254_740_993n };
    expect(loanOutstanding(jpy, [pay(1n)])).toBe(9_007_199_254_740_992n);
  });
});

describe('company wage maths', () => {
  it('allowanceAmount rounds halves up once, in the currency minor unit', () => {
    expect(allowanceAmount('1', 1n)).toBe(1n);
    expect(allowanceAmount('0.5', 1n)).toBe(1n); // 0.5 -> 1 (half up)
    expect(allowanceAmount('0.49', 1n)).toBe(0n);
    expect(allowanceAmount('2.5', 333n)).toBe(833n); // 832.5 -> 833
    expect(allowanceAmount('0.01', 100n)).toBe(1n);
    expect(allowanceAmount('1234.56', 1_000n)).toBe(1_234_560n); // BHD 3 decimals
    expect(allowanceAmount('3', 750n)).toBe(2_250n); // JPY has no fraction, still exact
  });
  it('rejects zero, negative, over-precise and absurd day counts and negative rates', () => {
    for (const d of ['0', '0.00', '-1', '1.234', '', 'abc', '10000', '1e2'])
      expect(allowanceAmount(d, 100n)).toBeNull();
    expect(allowanceAmount('1', -1n)).toBeNull();
    expect(allowanceAmount('1', 0n)).toBe(0n);
  });

  const baseLine = { calcMode: 'fixed_monthly' as const, claimsMinor: 0n };
  it('wageLine: advance larger than gross is capped and the rest carries', () => {
    const l = wageLine({ ...baseLine, fixedMinor: 1_000n, outstandingAdvanceMinor: 2_500n })!;
    expect(l).toMatchObject({ gross: 1_000n, recovery: 1_000n, net: 0n, carry: 1_500n });
  });
  it('wageLine: advance exactly equal to gross, and zero base with claims', () => {
    expect(
      wageLine({ ...baseLine, fixedMinor: 1_000n, outstandingAdvanceMinor: 1_000n }),
    ).toMatchObject({ net: 0n, carry: 0n });
    expect(
      wageLine({
        calcMode: 'fixed_monthly',
        fixedMinor: 0n,
        claimsMinor: 400n,
        outstandingAdvanceMinor: 100n,
      }),
    ).toMatchObject({ gross: 400n, recovery: 100n, net: 300n });
  });
  it('wageLine: null for negative or missing inputs; days_rate needs days and rate', () => {
    expect(wageLine({ ...baseLine, fixedMinor: -1n, outstandingAdvanceMinor: 0n })).toBeNull();
    expect(wageLine({ ...baseLine, fixedMinor: null, outstandingAdvanceMinor: 0n })).toBeNull();
    expect(
      wageLine({ ...baseLine, fixedMinor: 5n, claimsMinor: -1n, outstandingAdvanceMinor: 0n }),
    ).toBeNull();
    expect(wageLine({ ...baseLine, fixedMinor: 5n, outstandingAdvanceMinor: -1n })).toBeNull();
    expect(
      wageLine({
        calcMode: 'days_rate',
        days: '2.5',
        claimsMinor: 0n,
        outstandingAdvanceMinor: 0n,
      }),
    ).toBeNull();
    expect(
      wageLine({
        calcMode: 'days_rate',
        days: '26',
        rateMinor: 83_333n,
        claimsMinor: 0n,
        outstandingAdvanceMinor: 0n,
      })?.base,
    ).toBe(2_166_658n);
  });

  const entry = (over: Partial<CompanyEntry>): CompanyEntry =>
    ({
      id: `e${Math.random()}`,
      memberId: 'emp',
      kind: 'advance',
      status: 'approved',
      amount: 0n,
      occurredOn: '2026-11-01',
      reimbursementId: null,
      deleted: false,
      recoveryMinor: null,
      direction: 'company_to_employee',
      coversClaims: false,
      version: 1,
      periodStart: null,
      periodEnd: null,
      ...over,
    }) as unknown as CompanyEntry;

  it('outstandingAdvance: later advances excluded by date, cash returns and wage recoveries counted, floor 0', () => {
    const entries = [
      entry({ amount: 1_000n, occurredOn: '2026-10-01' }),
      entry({ amount: 500n, occurredOn: '2026-12-15' }),
      entry({ kind: 'wage_payment', amount: 9_000n, recoveryMinor: 300n }),
      entry({
        kind: 'reimbursement',
        direction: 'employee_to_company',
        amount: 200n,
        occurredOn: '2026-11-20',
      }),
    ];
    expect(outstandingAdvance(entries, 'emp', '2026-11-30')).toBe(500n);
    expect(outstandingAdvance(entries, 'emp', '2026-12-31')).toBe(1_000n);
    expect(outstandingAdvance(entries, 'emp', '2026-09-30')).toBe(0n);
    // over-recovered (returned more than advanced) never reads negative
    expect(
      outstandingAdvance(
        [entry({ amount: 100n }), entry({ kind: 'wage_payment', recoveryMinor: 900n })],
        'emp',
        '2026-12-31',
      ),
    ).toBe(0n);
  });
  it('outstandingAdvance: a wage recovery dated after `through` is excluded, like advances', () => {
    const entries = [
      entry({ amount: 1_000n, occurredOn: '2026-10-01' }),
      entry({ kind: 'wage_payment', recoveryMinor: 600n, occurredOn: '2026-11-10' }),
    ];
    expect(outstandingAdvance(entries, 'emp', '2026-11-05')).toBe(1_000n);
    expect(outstandingAdvance(entries, 'emp', '2026-11-10')).toBe(400n);
    expect(outstandingAdvance(entries, 'emp', '9999-12-31')).toBe(400n);
  });
  it('outstandingAdvance ignores deleted, unapproved and other people', () => {
    const entries = [
      entry({ amount: 100n, deleted: true }),
      entry({ amount: 100n, status: 'submitted' }),
      entry({ amount: 100n, memberId: 'other' }),
      entry({ amount: 70n }),
    ];
    expect(outstandingAdvance(entries, 'emp', '2026-12-31')).toBe(70n);
  });

  it('wagePaidInPeriod: adjacent days do not overlap, a single shared day does, later pay blocks earlier', () => {
    const paid = [
      entry({ kind: 'wage_payment', periodStart: '2026-11-08', periodEnd: '2026-11-14' }),
    ];
    expect(wagePaidInPeriod(paid, 'emp', '2026-11-15', '2026-11-21')).toBe(false);
    expect(wagePaidInPeriod(paid, 'emp', '2026-11-14', '2026-11-20')).toBe(true);
    expect(wagePaidInPeriod(paid, 'emp', '2026-11-01', '2026-11-07')).toBe(true);
    expect(wagePaidInPeriod(paid, 'other', '2026-11-08', '2026-11-14')).toBe(false);
  });

  it('buildWageRun + totals: gross - recovery = net across several people', () => {
    const entries = [
      entry({ memberId: 'a', amount: 3_000n }),
      entry({ memberId: 'b', amount: 100n }),
    ];
    const terms = new Map([
      ['a', { calcMode: 'fixed_monthly' as const, fixedMinor: 2_000n }],
      ['b', { calcMode: 'fixed_monthly' as const, fixedMinor: 2_000n }],
      ['c', { calcMode: 'days_rate' as const, days: '0', rateMinor: 5n }], // invalid, skipped
    ]);
    const lines = buildWageRun(entries, terms, '2026-11-30');
    expect(lines.map((l) => l.memberId)).toEqual(['a', 'b']);
    expect(wageRunTotals(lines)).toEqual({
      gross: 4_000n,
      recovery: 2_100n,
      net: 1_900n,
      paid: 1_900n,
    });
    expect(lines[0]).toMatchObject({ carry: 1_000n, net: 0n });
  });

  it('wageSiteSplit never loses or invents a minor unit', () => {
    for (const base of [1n, 2n, 7n, 1_000n, 1_001n, 999_999n]) {
      for (const sites of [
        ['a', 'b'],
        ['a', 'b', 'c'],
        ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
      ]) {
        const r = wageSiteSplit(base, sites);
        const total = r.splits ? r.splits.reduce((s, p) => s + BigInt(p.amountMinor), 0n) : base;
        expect(total).toBe(base);
      }
    }
  });
});
