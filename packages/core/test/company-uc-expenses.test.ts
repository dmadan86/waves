// Catalogue area D (core half): expenses, mileage, GST, reimbursement preview, capital caps, pools, site spend.
import { describe, expect, it } from 'vitest';

import {
  buildReimbursementPreview,
  capUsages,
  capWindow,
  companyEntryFromRow,
  companySpendItems,
  companySummary,
  dashboardStats,
  mileageAmount,
  poolBalance,
  projectSpend,
  validPoolReason,
  validateGstin,
  workingCapital,
  type CompanyPolicies,
  type CompanyPolicyRule,
} from '../src';

let n = 0;
const entry = (kind: string, amount: string, day: string, over: Record<string, unknown> = {}) => {
  n += 1;
  return companyEntryFromRow({
    id: `e${n}`,
    group_id: 'g',
    member_id: 'm',
    entry_kind: kind,
    amount,
    currency: 'INR',
    calc_mode: 'typed',
    occurred_on: day,
    status: 'approved',
    version: 1,
    created_at: `${day}T00:00:00Z`,
    deleted_at: null,
    ...over,
  } as never);
};
const pol = (...rules: CompanyPolicyRule[]): CompanyPolicies => ({ version: 1, rules });
const top = (id: string, amt: string, at: string, direction: 'in' | 'out' = 'in') =>
  ({
    id,
    type: 'capital',
    limitMinor: amt,
    direction,
    effect: 'warn',
    by: 'm',
    at,
  }) as CompanyPolicyRule;

describe('expenses core', () => {
  it('C0441 category totals by category in the statement summary', () => {
    const s = companySummary(
      [
        entry('expense', '100', '2026-11-01', { category: 'fuel' }),
        entry('expense', '200', '2026-11-02', { category: 'food' }),
        entry('expense', '50', '2026-11-03', { category: 'fuel' }),
      ],
      { from: '2026-11-01', to: '2026-11-30' },
    );
    expect(s.totals.byCategory.fuel).toBe(150n);
    expect(s.totals.byCategory.food).toBe(200n);
  });
  it('C0443 company-paid rent shows under company spent this month', () => {
    const e = entry('expense', '2500000', '2026-11-05', { paid_by_company: true, member_id: null });
    expect(dashboardStats([e], [], '2026-11-20').companySpentThisMonth).toBe(2500000n);
  });
  it('C0444 mileage 42.5 km at 8 per km = 340.00 (34000 minor)', () => {
    expect(mileageAmount('42.5', 800n)).toBe(34000n);
  });
  it('C0445 mileage 18.2 mi at 0.45 = 8.19 (819 minor)', () => {
    expect(mileageAmount('18.2', 45n)).toBe(819n);
  });
  it('C0449 a valid GSTIN passes the shape and checksum', () => {
    expect(validateGstin('27AAPFU0939F1ZV')).toBe(true);
  });
  it('C0450 an invalid GSTIN is rejected', () => {
    expect(validateGstin('27AAPFU0939F1ZX')).toBe(false);
    expect(validateGstin('BADGSTIN')).toBe(false);
  });
  it('C0464 claims 4300 and an advance 1000: payout 3300, advance netted once', () => {
    const claims = [entry('expense', '430000', '2026-11-01')];
    const adv = entry('advance', '100000', '2026-10-30');
    const p = buildReimbursementPreview([...claims, adv], { memberId: 'm', through: '2026-11-30' });
    expect(p.payoutMinor).toBe(330000n);
  });
  it('C0465 negative payout is visible to the phone (payout < 0)', () => {
    const p = buildReimbursementPreview(
      [entry('expense', '100000', '2026-11-01'), entry('advance', '400000', '2026-10-30')],
      { memberId: 'm', through: '2026-11-30' },
    );
    expect(p.payoutMinor).toBe(-300000n);
  });
});

describe('capital, caps, pools, sites', () => {
  const spend = (amt: string, day: string) => companySpendItems([entry('expense', amt, day)]);
  it('C0482 company-wide cap of 2,00,000 a month warns (over flag) but is only a flag', () => {
    const u = capUsages(
      pol({
        id: 'c',
        type: 'company_cap',
        limitMinor: '20000000',
        period: 'month',
        effect: 'warn',
      }),
      spend('25000000', '2026-11-05'),
      '2026-11-20',
    );
    expect(u[0]).toMatchObject({ over: true, limit: 20000000n });
  });
  it('C0483 working-capital top-up shows who, when, how much', () => {
    const p = pol(top('t1', '50000000', '2026-11-01T10:00:00Z'));
    expect(p.rules[0]).toMatchObject({
      by: 'm',
      at: '2026-11-01T10:00:00Z',
      limitMinor: '50000000',
    });
    expect(workingCapital(p, []).capital).toBe(50000000n);
  });
  it('C0484 working capital left = top-ups minus spend', () => {
    const wc = workingCapital(
      pol(top('t1', '50000000', '2026-11-01T10:00:00Z')),
      spend('12000000', '2026-11-05'),
    );
    expect(wc).toMatchObject({ capital: 50000000n, spent: 12000000n, left: 38000000n, set: true });
  });
  it('C0562 weekly cap window starts Monday', () => {
    expect(capWindow('week', 1, '2026-11-18').from).toBe('2026-11-16');
  });
  it('C0540 empty pool reason is invalid', () => {
    expect(validPoolReason('   ')).toBe(false);
  });
  it('C0541 pool reason of 501 characters is invalid, 500 is valid', () => {
    expect(validPoolReason('x'.repeat(501))).toBe(false);
    expect(validPoolReason('x'.repeat(500))).toBe(true);
  });
  it('C0537 vendor payment counted in the manager float', () => {
    const alloc = entry('allocation', '1190000', '2026-11-01', {
      member_id: 'mgr',
      funding_manager_id: 'mgr',
    });
    const b = poolBalance([alloc], 'mgr', [
      {
        id: 'v1',
        kind: 'payment',
        amount: 1000000n,
        status: 'approved',
        deleted: false,
        fundingManagerId: 'mgr',
        occurredOn: '2026-11-02',
      } as never,
    ]);
    expect(b.vendorPaid).toBe(1000000n);
    expect(b.balance).toBe(190000n);
  });
  it('C0556 float is not reset at month end: an October allocation counts in December', () => {
    const alloc = entry('allocation', '500000', '2026-10-01', {
      member_id: 'mgr',
      funding_manager_id: 'mgr',
    });
    expect(poolBalance([alloc], 'mgr').balance).toBe(500000n);
  });
  it('C0584 site spend: expense + bata + wage base + company-paid counted, advances are cash not spend', () => {
    const rows = [
      entry('expense', '1000', '2026-11-01', { project_id: 'p1' }),
      entry('allowance', '2000', '2026-11-01', {
        project_id: 'p1',
        calc_mode: 'days_rate',
        days: '2',
        rate_minor: '1000',
      }),
      entry('advance', '5000', '2026-11-01', { project_id: 'p1' }),
      entry('wages', '3000', '2026-11-01', { project_id: 'p1' }),
    ];
    expect(projectSpend(rows).get('p1')).toBe(6000n);
  });
});
