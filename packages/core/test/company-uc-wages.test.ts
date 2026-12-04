// Use-case verification (docs/qa/company-usecases-2026-12.md): the pure-core half of wages, attendance, leave, bata.
import { describe, expect, it } from 'vitest';
import {
  allowanceAmount,
  buildWageRun,
  companyEntryFromRow,
  dashboardStats,
  evenSplit,
  groupFollowUps,
  leaveBalance,
  minorUnitExponent,
  nextAttendance,
  nextWagePeriod,
  outstandingAdvance,
  wageLine,
  wageSiteSplit,
  workdayCounts,
  type CompanyEntryRow,
} from '../src';
import { workedDaysText, attendanceDaysText } from '../src/company/workday';

let n = 0;
const e = (row: Partial<CompanyEntryRow> & { entry_kind: string; amount: string | number }) =>
  companyEntryFromRow({
    id: `e${++n}`,
    group_id: 'g',
    member_id: 'emp',
    currency: 'INR',
    occurred_on: '2026-11-01',
    status: 'approved',
    created_at: `2026-11-01T00:00:${String(n % 60).padStart(2, '0')}Z`,
    ...row,
  });

const mk = (day: string, status: 'present' | 'half' | 'absent', memberId = 'raju') => ({
  memberId,
  day,
  status,
});
const rule = (o: Partial<Parameters<typeof workedDaysText>[4]> = {}) => ({
  holidays: [] as { startDay: string; endDay: string }[],
  leave: [] as Parameters<typeof workedDaysText>[4]['leave'][number][],
  paidHolidays: true,
  paidLeave: false,
  ...o,
});
const lv = (o: Partial<Parameters<typeof workedDaysText>[4]['leave'][number]> = {}) => ({
  memberId: 'raju',
  startDay: '2026-12-02',
  endDay: '2026-12-02',
  halfDay: false,
  kind: 'casual' as const,
  status: 'approved' as const,
  ...o,
});

describe('attendance and calendar days', () => {
  it('C0174 half day counts 0.5', () =>
    expect(attendanceDaysText([mk('2026-12-01', 'half')], 'raju', '2026-12-01', '2026-12-07')).toBe(
      '0.5',
    ));
  it('C0176 tap cycles present, half, absent, clear', () => {
    expect(nextAttendance(null)).toBe('present');
    expect(nextAttendance('present')).toBe('half');
    expect(nextAttendance('half')).toBe('absent');
    expect(nextAttendance('absent')).toBeNull();
  });
  it('C0199 paid holiday: unmarked worker gets 1 day for that date', () =>
    expect(
      workedDaysText(
        [],
        'raju',
        '2027-01-12',
        '2027-01-18',
        rule({ holidays: [{ startDay: '2027-01-15', endDay: '2027-01-15' }] }),
      ),
    ).toBe('1'));
  it('C0200 holiday on a Sunday counts 1 once', () =>
    expect(
      workedDaysText(
        [],
        'raju',
        '2026-12-06',
        '2026-12-06',
        rule({ holidays: [{ startDay: '2026-12-06', endDay: '2026-12-06' }] }),
      ),
    ).toBe('1'));
  it('C0201 marked present on a paid holiday counts 1, not 2', () =>
    expect(
      workedDaysText(
        [mk('2026-12-25', 'present')],
        'raju',
        '2026-12-25',
        '2026-12-25',
        rule({ holidays: [{ startDay: '2026-12-25', endDay: '2026-12-25' }] }),
      ),
    ).toBe('1'));
  it('C0203 approved paid casual leave, no mark: counts 1', () =>
    expect(
      workedDaysText([], 'raju', '2026-12-02', '2026-12-02', rule({ leave: [lv({ paid: true })] })),
    ).toBe('1'));
  it('C0204 approved unpaid leave, no mark: counts 0', () =>
    expect(
      workedDaysText(
        [],
        'raju',
        '2026-12-02',
        '2026-12-02',
        rule({ leave: [lv({ paid: false })] }),
      ),
    ).toBe(''));
  it('C0205 approved half-day paid leave counts 0.5', () =>
    expect(
      workedDaysText(
        [],
        'raju',
        '2026-12-02',
        '2026-12-02',
        rule({ leave: [lv({ paid: true, halfDay: true })] }),
      ),
    ).toBe('0.5'));
  it('C0206 leave but owner marks present: the mark wins, 1 day', () =>
    expect(
      workedDaysText(
        [mk('2026-12-02', 'present')],
        'raju',
        '2026-12-02',
        '2026-12-02',
        rule({ leave: [lv({ paid: true })] }),
      ),
    ).toBe('1'));
  it('C0207 pending leave does not count until approved', () =>
    expect(
      workedDaysText(
        [],
        'raju',
        '2026-12-02',
        '2026-12-02',
        rule({ leave: [lv({ paid: true, status: 'pending' })] }),
      ),
    ).toBe(''));
  it('C0345 joined on Wednesday of a Mon-Sat week: days count from attendance (3)', () =>
    expect(
      attendanceDaysText(
        [mk('2026-12-02', 'present'), mk('2026-12-03', 'present'), mk('2026-12-04', 'present')],
        'raju',
        '2026-11-30',
        '2026-12-05',
      ),
    ).toBe('3'));
  it('C0235 [UNKNOWN] header counts: core gives unmarked/blocked only', () => {
    const c = workdayCounts(['a', 'b', 'c'], [mk('2026-12-04', 'present', 'a')], [], '2026-12-04');
    expect(c.unmarked).toBe(2);
    // present/half/absent tallies are not a core helper: UI-side.
  });
});

describe('leave balance rules', () => {
  const r = { accrualPerMonth: 1, carryForward: true, carryForwardCap: null, annualCap: null };
  it('C0254 joined on the 16th: accrual starts next month', () =>
    expect(
      leaveBalance({ rule: r, joinedOn: '2026-03-16', asOf: '2026-03-31', uses: [] }).balance,
    ).toBe(0));
  it('C0255 joined on the 15th: accrual starts that month', () =>
    expect(
      leaveBalance({ rule: r, joinedOn: '2026-03-15', asOf: '2026-03-31', uses: [] }).balance,
    ).toBe(1));
  it('C0271 31 Dec to 1 Jan with 4 casual days left: carry follows the rule (carry on keeps 4, off resets)', () => {
    const base = { joinedOn: '2026-09-01', uses: [] };
    const on = leaveBalance({ ...base, rule: r, asOf: '2027-01-15' });
    expect(on.carriedIn).toBe(4);
    const off = leaveBalance({ ...base, rule: { ...r, carryForward: false }, asOf: '2027-01-15' });
    expect(off.carriedIn).toBe(0);
    const capped = leaveBalance({
      ...base,
      rule: { ...r, carryForwardCap: 2 },
      asOf: '2027-01-15',
    });
    expect(capped.carriedIn).toBe(2);
  });
});

describe('wage arithmetic', () => {
  const line = (days: string, rate: bigint, claims = 0n, adv = 0n) =>
    wageLine({
      calcMode: 'days_rate',
      days,
      rateMinor: rate,
      claimsMinor: claims,
      outstandingAdvanceMinor: adv,
    })!;
  it('C0276 6 x 800 = 4,800', () => expect(line('6', 80000n).gross).toBe(480000n));
  it('C0277 5.5 x 650 = 3,575', () => expect(line('5.5', 65000n).gross).toBe(357500n));
  it('C0278 2.5 x 733.33 rounds half up once to 1,833.33', () =>
    expect(line('2.5', 73333n).gross).toBe(183333n));
  it('C0284 fixed weekly 5,000', () =>
    expect(
      wageLine({
        calcMode: 'fixed_weekly',
        fixedMinor: 500000n,
        claimsMinor: 0n,
        outstandingAdvanceMinor: 0n,
      })!.gross,
    ).toBe(500000n));
  it('C0287 advance 2,000 against 4,800: recovery 2,000, net 2,800', () => {
    const l = line('6', 80000n, 0n, 200000n);
    expect([l.recovery, l.net]).toEqual([200000n, 280000n]);
  });
  it('C0288 advance 6,000 against 4,800: recovery 4,800, net 0, 1,200 carries', () => {
    const l = line('6', 80000n, 0n, 600000n);
    expect([l.recovery, l.net, l.carry]).toEqual([480000n, 0n, 120000n]);
  });
  it('C0289 next week with 1,200 carried: recovery 1,200, net 3,600', () => {
    const l = line('6', 80000n, 0n, 120000n);
    expect([l.recovery, l.net]).toEqual([120000n, 360000n]);
  });
  it('C0292 bata 750 + mileage 320 fold in: gross 4,800 + 1,070', () => {
    const entries = [
      e({ entry_kind: 'allowance', amount: 75000 }),
      e({ entry_kind: 'expense', amount: 32000, calc_mode: 'distance_rate' }),
    ];
    const run = buildWageRun(
      entries,
      new Map([['emp', { calcMode: 'days_rate' as const, days: '6', rateMinor: 80000n }]]),
      '2026-12-01',
    );
    expect(run[0]!.gross).toBe(587000n);
    expect(run[0]!.claimIds).toHaveLength(2);
  });
  it('C0301 split 4,800 across two sites 2,400 + 2,400', () =>
    expect(evenSplit(480000n, 2)).toEqual([240000n, 240000n]));
  it('C0302 5,000 across 3 sites: first sites take the remainder', () =>
    expect(evenSplit(500000n, 3)).toEqual([166667n, 166667n, 166666n]));
  it('C0301b one site goes to that site; several give splits that sum to the base', () => {
    const s = wageSiteSplit(480000n, ['a', 'b']);
    expect(s.splits!.reduce((t, p) => t + BigInt(p.amountMinor), 0n)).toBe(480000n);
  });
  it('C0344 next period starts the day after the last paid week', () => {
    const entries = [
      e({
        entry_kind: 'wage_payment',
        amount: 1,
        period_start: '2026-11-24',
        period_end: '2026-11-30',
      }),
    ];
    expect(nextWagePeriod(entries, 'emp', '2026-11-01', '2026-12-07')).toEqual({
      start: '2026-12-01',
      end: '2026-12-07',
    });
  });
  it('C0361 [core] wage rows are tallied from the wage base: gross minus folded claims', () => {
    const l = line('6', 80000n, 107000n);
    expect(l.base).toBe(480000n);
  });
  it('C0362 dashboard "Paid this month" counts approved payments only', () => {
    const entries = [
      e({
        entry_kind: 'wage_payment',
        amount: 100000,
        occurred_on: '2026-12-02',
        status: 'approved',
      }),
      e({
        entry_kind: 'wage_payment',
        amount: 50000,
        occurred_on: '2026-12-02',
        status: 'submitted',
      }),
      e({
        entry_kind: 'wage_payment',
        amount: 70000,
        occurred_on: '2026-12-02',
        status: 'rejected',
      }),
    ];
    expect(dashboardStats(entries, ['emp'], '2026-12-04').paidThisMonth).toBe(100000n);
  });
  it('C0367 cash returned reduces outstanding advance', () => {
    const entries = [
      e({ entry_kind: 'advance', amount: 200000 }),
      e({ entry_kind: 'reimbursement', amount: 100000, direction: 'employee_to_company' }),
    ];
    expect(outstandingAdvance(entries, 'emp', '2026-12-31')).toBe(100000n);
  });
  it('C0368 [UNKNOWN] 3 x 333.335 is not enterable: rates are whole minor units', () => {
    // 3 days x rate 33334 minor (333.34) = 1,000.02; 333.335 cannot be a rate. Half-up itself: 0.5 x 3 minor = 2.
    expect(allowanceAmount('0.5', 3n)).toBe(2n);
  });
  it('C0332 zero-decimal currency (JPY): whole yen, half up', () => {
    expect(minorUnitExponent('JPY')).toBe(0);
    expect(allowanceAmount('2.5', 5001n)).toBe(12503n);
  });
  it('C0333 three-decimal currency (KWD): keeps 3 decimals', () => {
    expect(minorUnitExponent('KWD')).toBe(3);
    expect(allowanceAmount('2.5', 12345n)).toBe(30863n);
  });
  it('C0390 advances out includes people who left (not in the live list is still counted if listed)', () => {
    const entries = [
      e({ entry_kind: 'advance', amount: 1000000, member_id: 'left' }),
      e({ entry_kind: 'advance', amount: 850000, member_id: 'emp' }),
    ];
    const d = dashboardStats(entries, ['emp', 'left'], '2026-12-04');
    expect(d.advancesOutstanding).toBe(1850000n);
    expect(d.advanceHolders).toBe(2);
  });
});

describe('bata arithmetic', () => {
  it('C0398 2.5 days x 250 = 625', () => expect(allowanceAmount('2.5', 25000n)).toBe(62500n));
  it('C0401 0.33 days x 250 = 82.50', () => expect(allowanceAmount('0.33', 25000n)).toBe(8250n));
  it('C0411 UK per-diem 25 x 4 = 100', () => expect(allowanceAmount('4', 2500n)).toBe(10000n));
  it('C0412 US per-diem 59 x 3.5 = 206.50', () =>
    expect(allowanceAmount('3.5', 5900n)).toBe(20650n));
});

describe('follow-ups', () => {
  it('C0624 client-linked tasks group into Overdue, Today, This week, Later', () => {
    const t = (id: string, day: string) => ({
      id,
      day,
      dueTime: null,
      status: 'todo' as const,
      clientId: 'c',
    });
    const g = groupFollowUps(
      [t('a', '2026-12-01'), t('b', '2026-12-04'), t('c', '2026-12-08'), t('d', '2026-12-30')],
      '2026-12-04',
    );
    expect([g.overdue.length, g.today.length, g.week.length, g.later.length]).toEqual([1, 1, 1, 1]);
  });
});
