import { describe, expect, it } from 'vitest';
import {
  attendanceHoursText,
  buildWageRun,
  companyEntryFromRow,
  decimalTimesRate,
  entryDelta,
  materialiseCompanyEntries,
  outstandingAdvance,
  emptyMirror,
  materialiseAttendance,
  reconcile,
  SyncTable,
  wageDueOutstanding,
  wageLine,
  wageLinePayload,
  wageRunTotals,
  type CompanyEntryRow,
  type QueuedMutation,
  type SyncChange,
  type WageTerms,
} from '../src';

const base = { claimsMinor: 0n, outstandingAdvanceMinor: 0n };
const entry = (row: Partial<CompanyEntryRow>) =>
  companyEntryFromRow({
    id: `e${Math.random()}`,
    group_id: 'g',
    member_id: 'emp',
    currency: 'INR',
    occurred_on: '2026-11-01',
    status: 'approved',
    created_at: '2026-11-01T00:00:00Z',
    entry_kind: 'wage_payment',
    amount: '0',
    ...row,
  });

describe('decimalTimesRate', () => {
  it('rounds half up once and rejects zero, bad text and too many places', () => {
    expect(decimalTimesRate('7.5', 2, 333n)).toBe(2498n); // 2497.5
    expect(decimalTimesRate('1200.5', 3, 5n)).toBe(6003n); // 6002.5
    expect(decimalTimesRate('0.001', 3, 499n)).toBe(0n); // 0.499 rounds down
    expect(decimalTimesRate('0.001', 3, 500n)).toBe(1n); // exactly 0.5 rounds up
    expect(decimalTimesRate('0', 2, 100n)).toBeNull();
    expect(decimalTimesRate('1.234', 2, 100n)).toBeNull();
    expect(decimalTimesRate('x', 2, 100n)).toBeNull();
    expect(decimalTimesRate('1', 2, -1n)).toBeNull();
  });
});

describe('advance write-off', () => {
  it('reduces the advance still to recover', () => {
    const e = (row: Partial<CompanyEntryRow>) => entry({ occurred_on: '2026-11-01', ...row });
    const adv = e({ id: 'a1', entry_kind: 'advance', amount: '1000' });
    const off = e({ id: 'a2', entry_kind: 'advance_writeoff', amount: '300' });
    expect(outstandingAdvance([adv, off], 'emp', '2026-11-30')).toBe(700n);
  });
});

describe('wageLine: hours, overtime, piece rate', () => {
  it('hours x rate plus overtime joins the wage base', () => {
    const l = wageLine({
      ...base,
      calcMode: 'hours_rate',
      hours: '7.5',
      rateMinor: 333n,
      otHours: '2.25',
      otRateMinor: 500n,
    })!;
    expect([l.base, l.overtime, l.gross, l.net]).toEqual([3623n, 1125n, 3623n, 3623n]);
  });
  it('overtime on a days line; rate 0 adds nothing; hours without a rate are invalid', () => {
    const days = wageLine({
      ...base,
      calcMode: 'days_rate',
      days: '6',
      rateMinor: 800n,
      otHours: '3',
      otRateMinor: 100n,
    })!;
    expect(days.gross).toBe(5100n);
    expect(
      wageLine({ ...base, calcMode: 'typed', fixedMinor: 10n, otHours: '2', otRateMinor: 0n })!
        .gross,
    ).toBe(10n);
    expect(wageLine({ ...base, calcMode: 'typed', fixedMinor: 10n, otHours: '2' })).toBeNull();
  });
  it('piece rate: qty x rate, qty 0 refused', () => {
    expect(wageLine({ ...base, calcMode: 'qty_rate', qty: '1200', rateMinor: 200n })!.gross).toBe(
      240000n,
    );
    expect(wageLine({ ...base, calcMode: 'qty_rate', qty: '0', rateMinor: 200n })).toBeNull();
  });
});

describe('wageLine: recovery, deductions, rounding, part pay', () => {
  const fixed = { ...base, calcMode: 'fixed_weekly' as const, fixedMinor: 60000n };
  it('recovery defaults to the maximum; the owner may choose 0..max, never more', () => {
    const adv = { ...fixed, outstandingAdvanceMinor: 25000n };
    expect(wageLine(adv)!.recovery).toBe(25000n);
    expect(wageLine({ ...adv, recoveryMinor: 0n })!.net).toBe(60000n);
    expect(wageLine({ ...adv, recoveryMinor: 10000n })!.carry).toBe(15000n);
    expect(wageLine({ ...adv, recoveryMinor: 25001n })).toBeNull();
    expect(wageLine({ ...adv, recoveryMinor: -1n })).toBeNull();
  });
  it('deductions and rounding come off the net, which is never negative', () => {
    const l = wageLine({
      ...fixed,
      deductions: [{ label: 'Tool', amountMinor: 5000n }],
      roundingMinor: -100n,
      maxRoundingMinor: 100n,
    })!;
    expect([l.deductions, l.rounding, l.net]).toEqual([5000n, -100n, 54900n]);
    expect(wageLine({ ...fixed, deductions: [{ label: 'x', amountMinor: 60001n }] })).toBeNull();
    expect(wageLine({ ...fixed, roundingMinor: 101n, maxRoundingMinor: 100n })).toBeNull();
    expect(wageLine({ ...fixed, roundingMinor: 1n })).toBeNull(); // cap 0 unless the screen sets it
    const six = Array.from({ length: 6 }, () => ({ label: 'x', amountMinor: 1n }));
    expect(wageLine({ ...fixed, deductions: six })).toBeNull();
    expect(wageLine({ ...fixed, deductions: [{ label: ' ', amountMinor: 1n }] })).toBeNull();
  });
  it('part pay keeps the rest due; earlier due is paid within what is outstanding', () => {
    const part = wageLine({ ...fixed, paidMinor: 40000n })!;
    expect([part.net, part.paid, part.due]).toEqual([60000n, 40000n, 20000n]);
    expect(wageLine({ ...fixed, paidMinor: 60001n })).toBeNull();
    const next = wageLine({ ...fixed, dueMinor: 20000n, dueOutstandingMinor: 20000n })!;
    expect([next.payable, next.paid, next.due]).toEqual([80000n, 80000n, 0n]);
    expect(wageLine({ ...fixed, dueMinor: 1n, dueOutstandingMinor: 0n })).toBeNull();
  });
});

describe('wage run with contractor fields', () => {
  const part = entry({
    id: 'w1',
    period_start: '2026-10-01',
    period_end: '2026-10-07',
    gross_minor: '1000',
    claims_minor: '0',
    recovery_minor: '0',
    amount: '400',
    wage_due_minor: '600',
    wage_run_id: 'r',
  });
  it('due outstanding and the balance effect follow the part payment', () => {
    expect(wageDueOutstanding([part], 'emp')).toBe(600n);
    expect(entryDelta(part)).toBe(600n);
    const clears = entry({
      id: 'w2',
      period_start: '2026-10-08',
      period_end: '2026-10-14',
      gross_minor: '500',
      claims_minor: '0',
      recovery_minor: '0',
      amount: '1100',
      due_paid_minor: '600',
      wage_run_id: 'r2',
    });
    expect(wageDueOutstanding([part, clears], 'emp')).toBe(0n);
    expect(entryDelta(clears)).toBe(-600n);
  });
  it('builds per-person period ends and exposes only used fields in the payload', () => {
    const terms = new Map<string, WageTerms>([
      [
        'emp',
        {
          calcMode: 'qty_rate',
          qty: '10',
          unitLabel: 'bricks',
          rateMinor: 200n,
          deductions: [{ label: 'Tool', amountMinor: 100n }],
          roundingMinor: -5n,
          dueMinor: 600n,
          paidMinor: 1000n,
          recoveryMinor: 0n,
        },
      ],
    ]);
    const [l] = buildWageRun([part], terms, () => '2026-10-20', 100n);
    expect(l).toMatchObject({ gross: 2000n, net: 1895n, payable: 2495n, paid: 1000n });
    expect(wageLinePayload(l!)).toEqual({
      qty: '10',
      unitLabel: 'bricks',
      recoveryMinor: '0',
      deductions: [{ label: 'Tool', amountMinor: '100' }],
      roundingMinor: '-5',
      dueMinor: '600',
      paidMinor: '1000',
    });
    expect(wageRunTotals([l!]).paid).toBe(1000n);
    const plain = buildWageRun(
      [],
      new Map([['emp', { calcMode: 'fixed_weekly', fixedMinor: 5n }]]),
      '2026-10-20',
    )[0]!;
    expect(wageLinePayload(plain)).toEqual({});
  });
});

describe('attendanceHoursText', () => {
  it('sums hours and overtime inside the period, blank when none', () => {
    const marks = [
      { memberId: 'a', day: '2026-11-02', hours: '8', otHours: '1.5' },
      { memberId: 'a', day: '2026-11-03', hours: '7.25' },
      { memberId: 'a', day: '2026-11-09', hours: '9' },
      { memberId: 'b', day: '2026-11-02', hours: '5' },
    ];
    expect(attendanceHoursText(marks, 'a', '2026-11-01', '2026-11-07')).toEqual({
      hours: '15.25',
      otHours: '1.5',
    });
    expect(attendanceHoursText(marks, 'c', '2026-11-01', '2026-11-07')).toEqual({
      hours: '',
      otHours: '',
    });
  });
});

describe('attendance hours in the mirror', () => {
  const pulled = reconcile(emptyMirror(), [
    {
      table: SyncTable.CompanyAttendance,
      groupId: 'g',
      seq: 1,
      row: {
        group_id: 'g',
        deleted_at: null,
        id: 'x',
        member_id: 'a',
        day: '2026-11-02',
        status: 'present',
        note: null,
        hours: '8.00',
        ot_hours: '2.50',
      },
    } as SyncChange,
  ]).state;
  const q = (payload: Record<string, unknown>, n: number): QueuedMutation =>
    ({
      clientMutationId: `m${n}`,
      kind: 'company_attendance.set',
      groupId: 'g',
      payload: { memberId: 'a', day: '2026-11-02', note: null, ...payload },
      seq: n,
      clientCreatedAt: '2026-11-02T00:00:00Z',
    }) as unknown as QueuedMutation;
  const get = (queue: QueuedMutation[]) =>
    materialiseAttendance(pulled, queue, { groupId: 'g' }).get('a|2026-11-02');
  it('shows pulled hours trimmed; a re-mark without hours keeps them', () => {
    expect(get([])).toMatchObject({ hours: '8', otHours: '2.5' });
    expect(get([q({ status: 'half' }, 1)])).toMatchObject({
      status: 'half',
      hours: '8',
      otHours: '2.5',
    });
  });
  it('0 clears one figure, a new figure replaces it, absent carries none', () => {
    expect(get([q({ status: 'present', otHours: '0', hours: '9.50' }, 1)])).toEqual({
      memberId: 'a',
      day: '2026-11-02',
      status: 'present',
      note: null,
      hours: '9.5',
    });
    expect(get([q({ status: 'absent' }, 1)])?.hours).toBeUndefined();
  });
});

describe('queued due payment', () => {
  it('shows at once as a paid due, clearing the outstanding due', () => {
    const q = {
      clientMutationId: 'm1',
      kind: 'company_wage.due_pay',
      groupId: 'g',
      payload: {
        entryId: 'd1',
        memberId: 'emp',
        amountMinor: '200',
        paidOn: '2026-11-08',
        note: null,
      },
      seq: 1,
      clientCreatedAt: '2026-11-08T00:00:00Z',
    } as unknown as QueuedMutation;
    const rows = materialiseCompanyEntries(emptyMirror(), [q], { groupId: 'g', currency: 'INR' });
    const e = companyEntryFromRow(rows[0] as never);
    expect([e.kind, e.amount, e.duePaidMinor]).toEqual(['wage_payment', 200n, 200n]);
    expect(e.periodEnd).toBeNull();
  });
  it("a manager's queued due payment is funded from their pool, an owner's from no one", () => {
    const q = {
      clientMutationId: 'm1',
      kind: 'company_wage.due_pay',
      groupId: 'g',
      payload: {
        entryId: 'd1',
        memberId: 'emp',
        amountMinor: '200',
        paidOn: '2026-11-08',
        note: null,
      },
      seq: 1,
      clientCreatedAt: '2026-11-08T00:00:00Z',
    } as unknown as QueuedMutation;
    const rowOf = (extra: object) =>
      materialiseCompanyEntries(emptyMirror(), [q], {
        groupId: 'g',
        currency: 'INR',
        ...extra,
      })[0] as never as {
        funding_manager_id: string | null;
      };
    expect(rowOf({ myMemberId: 'mgr', myIsManager: true }).funding_manager_id).toBe('mgr');
    expect(rowOf({ myMemberId: 'own', myIsAdmin: true }).funding_manager_id).toBeNull();
  });
});
