import { describe, expect, it } from 'vitest';

import {
  decodeProperty,
  decodeRecurring,
  decodeTenancy,
  type PersonalRecurring,
  type PersonalTenancy,
  type PersonalTxn,
} from '@waves/core';

import {
  checkLeaveDate,
  checkNewTenantStart,
  checkTenancyDates,
  pastTenancyPlan,
  periodDates,
  planWealthReminders,
  plainAmount,
  rentPeriod,
  tenancySpan,
  tenantHistory,
  yearCsv,
} from '../src/lib/wealthPlan';

const prop = decodeProperty('p1', { name: 'Flat', currency: 'USD' });

const rule = (id: string, tenancyId: string, o: Record<string, unknown>): PersonalRecurring =>
  decodeRecurring(id, {
    txnKind: 'income',
    amount: '1000',
    cadence: 'monthly',
    interval: 1,
    tenancyId,
    autoPost: false,
    active: false,
    ...o,
  });
const pay = (id: string, ruleId: string, date: string, amount = 1000n): PersonalTxn =>
  ({
    id,
    kind: 'income',
    amount,
    currency: 'USD',
    category: 'inc.rent',
    note: null,
    date,
    recurringId: ruleId,
    propertyId: 'p1',
  }) as unknown as PersonalTxn;
const spend = (id: string, date: string, amount: bigint): PersonalTxn =>
  ({
    id,
    kind: 'expense',
    amount,
    currency: 'USD',
    date,
    propertyId: 'p1',
  }) as unknown as PersonalTxn;

// A tenant change mid-year: Asha 1 Jan - 31 Mar 2026 at 1000, Ben from 1 Apr at 1200.
const asha: PersonalTenancy = decodeTenancy('t1', {
  propertyId: 'p1',
  tenantName: 'Asha',
  status: 'closed',
  startDate: '2026-01-01',
  endedOn: '2026-03-31',
  depositHeld: '500',
  depositReturned: '500',
  depositKept: '0',
});
const ben: PersonalTenancy = decodeTenancy('t2', {
  propertyId: 'p1',
  tenantName: 'Ben',
  status: 'active',
  startDate: '2026-04-01',
});
const rules = [
  rule('r1', 't1', { anchorDate: '2026-01-01', nextDate: '2026-01-01', endDate: '2026-03-31' }),
  rule('r2', 't2', {
    amount: '1200',
    anchorDate: '2026-04-01',
    nextDate: '2026-04-01',
    active: true,
  }),
];
const txns = [
  pay('a', 'r1', '2026-01-01'),
  pay('b', 'r1', '2026-02-01'),
  pay('c', 'r1', '2026-03-01'),
  pay('d', 'r2', '2026-04-02', 1200n),
  spend('e', '2026-05-10', 300n),
  spend('f', '2025-12-10', 999n),
];

describe('year totals across a tenant change', () => {
  const y = rentPeriod('p1', [asha, ben], rules, txns, '2026-01-01', '2026-12-31');
  it('adds both tenancies, and the months say who they belong to', () => {
    expect(y.expected).toBe(3000n + 9n * 1200n);
    expect(y.received).toBe(3000n + 1200n);
    expect(y.pending).toBe(8n * 1200n);
    expect(y.expenses).toBe(300n);
    expect(y.net).toBe(4200n - 300n);
    expect(y.months.filter((m) => m.tenant === 'Asha')).toHaveLength(3);
    expect(y.months.find((m) => m.month === '2026-04')?.tenant).toBe('Ben');
  });
  it('leaves other years out', () => {
    const prev = rentPeriod('p1', [asha, ben], rules, txns, '2025-01-01', '2025-12-31');
    expect(prev.expected).toBe(0n);
    expect(prev.expenses).toBe(999n);
  });
  it('exports a CSV with a month row per tenant and totals', () => {
    const csv = yearCsv(prop, 2026, y, {
      month: 'Month',
      tenant: 'Tenant',
      expected: 'Expected',
      received: 'Received',
      pending: 'Pending',
      expenses: 'Expenses',
      net: 'Net',
    });
    const lines = csv.split('\n');
    expect(lines[1]).toBe('2026-01,Asha,10.00,10.00,0.00');
    expect(lines.at(-1)).toBe('Net,,39.00,,');
  });
  it('lists the current tenant first, then past ones, with totals', () => {
    const rows = tenantHistory('p1', [asha, ben], rules, txns);
    expect(rows.map((r) => r.tenancy.tenantName)).toEqual(['Ben', 'Asha']);
    expect(rows[1]!.received).toBe(3000n);
    expect(rows[1]!.deposit).toBe('returned');
    expect(rows[0]!.deposit).toBe('held');
  });
});

describe('a past tenancy', () => {
  const input = {
    propertyId: 'p1',
    propertyName: 'Flat',
    currency: prop.currency,
    name: 'Old',
    rent: 1000n,
    frequency: 'monthly' as const,
    from: '2025-01-15',
    to: '2025-06-14',
    deposit: 2000n,
    depositReturned: 500n,
    markReceived: false,
  };
  it('creates no live rules and no reminders', () => {
    const plan = pastTenancyPlan(input);
    expect(plan.rule.active).toBe(false);
    expect(plan.rule.autoPost).toBe(false);
    expect(plan.rule.endDate).toBe('2025-06-14');
    expect(plan.tenancy.status).toBe('closed');
    expect(plan.paymentDates).toEqual([]);
    const tn: PersonalTenancy = { id: 'tx', ...plan.tenancy };
    const r: PersonalRecurring = { id: 'rx', tenancyId: 'tx', ...plan.rule };
    const out = planWealthReminders({
      investments: [],
      properties: [prop],
      tenancies: [tn],
      recurrings: [r],
      txns: [],
      today: '2026-12-01',
      now: new Date(2026, 11, 1).getTime(),
    });
    expect(out).toEqual([]);
  });
  it('records the deposit outcome and entries only when asked', () => {
    const plan = pastTenancyPlan({ ...input, markReceived: true });
    expect(plan.tenancy.depositKept).toBe(1500n);
    expect(plan.paymentDates).toEqual([
      '2025-01-15',
      '2025-02-15',
      '2025-03-15',
      '2025-04-15',
      '2025-05-15',
    ]);
  });
  it('steps weekly periods up to the end date', () => {
    expect(periodDates('weekly', '2026-01-01', '2026-01-22')).toHaveLength(4);
  });
});

describe('date validation', () => {
  const others = [{ start: '2026-01-01', end: '2026-03-31' }];
  const ok = { today: '2026-12-01', others };
  it('needs both dates, in order, not in the future', () => {
    expect(checkTenancyDates({ from: null, to: '2025-01-01', ...ok })).toBe('missing');
    expect(checkTenancyDates({ from: '2025-05-01', to: '2025-04-01', ...ok })).toBe('order');
    expect(checkTenancyDates({ from: '2025-01-01', to: '2027-01-01', ...ok })).toBe('future');
    expect(checkTenancyDates({ from: '2025-01-01', to: '2025-12-31', ...ok })).toBeNull();
  });
  it('rejects overlap with another tenant but allows a same-day handover', () => {
    expect(checkTenancyDates({ from: '2025-11-01', to: '2026-02-01', ...ok })).toBe('overlap');
    expect(checkTenancyDates({ from: '2025-06-01', to: '2026-01-01', ...ok })).toBeNull();
    expect(checkTenancyDates({ from: '2026-03-31', to: '2026-05-01', ...ok })).toBeNull();
    // An open-ended current tenant blocks everything after its start.
    const open = [{ start: '2026-04-01', end: null }];
    expect(
      checkTenancyDates({
        from: '2026-05-01',
        to: '2026-06-01',
        today: '2026-12-01',
        others: open,
      }),
    ).toBe('overlap');
  });
  it('keeps "tenant left" between the start and today', () => {
    expect(checkLeaveDate('2026-12-01', '2026-04-01', '2026-12-01')).toBeNull();
    expect(checkLeaveDate('2026-03-01', '2026-04-01', '2026-12-01')).toBe('beforeStart');
    expect(checkLeaveDate('2026-12-02', '2026-04-01', '2026-12-01')).toBe('future');
  });
});

describe('old records without the new dates', () => {
  it('starts at the first rule or payment when startDate is missing', () => {
    const old = decodeTenancy('t9', { propertyId: 'p1', tenantName: 'Old', status: 'active' });
    const r = [rule('r9', 't9', { anchorDate: '2025-03-05', active: true })];
    expect(tenancySpan(old, r, [pay('x', 'r9', '2025-03-06')])).toEqual({
      start: '2025-03-05',
      end: null,
    });
  });
  it('ends a closed tenancy with no endedOn at its last rule end, else last payment', () => {
    const old = decodeTenancy('t9', { propertyId: 'p1', tenantName: 'Old', status: 'closed' });
    const withEnd = [rule('r9', 't9', { anchorDate: '2025-03-05', endDate: '2025-08-04' })];
    expect(tenancySpan(old, withEnd, []).end).toBe('2025-08-04');
    const noEnd = [rule('r9', 't9', { anchorDate: '2025-03-05' })];
    expect(tenancySpan(old, noEnd, [pay('x', 'r9', '2025-06-06')]).end).toBe('2025-06-06');
  });
  it('formats amounts for a spreadsheet', () => {
    expect(plainAmount(125000n, 'USD')).toBe('1250.00');
    expect(plainAmount(-5n, 'USD')).toBe('-0.05');
  });
});

describe('new current tenant against past tenancies', () => {
  const others = [{ start: '2026-01-01', end: '2026-03-31' }];
  it('rejects a start inside a past tenancy, allows a same-day handover or later', () => {
    expect(checkNewTenantStart('2026-02-01', others)).toBe('overlap');
    expect(checkNewTenantStart('2026-03-31', others)).toBeNull();
    expect(checkNewTenantStart('2026-04-15', others)).toBeNull();
  });
});

describe('a deposit kept counts as income in the end month', () => {
  const kept = decodeTenancy('tk', {
    propertyId: 'p1',
    tenantName: 'Kay',
    status: 'closed',
    startDate: '2026-01-01',
    endedOn: '2026-03-31',
    depositHeld: '500',
    depositReturned: '200',
    depositKept: '300',
  });
  it('adds it to the year total and the tenancy row, for either path', () => {
    const none: PersonalRecurring[] = [];
    const y = rentPeriod('p1', [kept], none, [], '2026-01-01', '2026-12-31');
    expect(y.received).toBe(300n);
    expect(rentPeriod('p1', [kept], none, [], '2026-04-01', '2026-12-31').received).toBe(0n);
    expect(tenantHistory('p1', [kept], none, [])[0]!.received).toBe(300n);
    // The past-tenant plan stores the same fields "Tenant left" does.
    const plan = pastTenancyPlan({
      propertyId: 'p1',
      propertyName: 'Flat',
      currency: prop.currency,
      name: 'Kay',
      rent: 1000n,
      frequency: 'monthly',
      from: '2026-01-01',
      to: '2026-03-31',
      deposit: 500n,
      depositReturned: 200n,
      markReceived: false,
    });
    const tn: PersonalTenancy = { id: 'tp', ...plan.tenancy };
    expect(rentPeriod('p1', [tn], none, [], '2026-01-01', '2026-12-31').received).toBe(300n);
  });
});
