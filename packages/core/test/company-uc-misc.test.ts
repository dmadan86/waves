// Use-case verification (docs/qa/company-usecases-2026-12.md), area E, Core rows.
import { describe, expect, it } from 'vitest';
import {
  companyEntryFromRow,
  companyStatement,
  companySummary,
  currencySymbol,
  dashboardStats,
  defaultDistanceUnit,
  evaluateCompanyPolicies,
  formatDistance,
  mileageAmount,
  minorUnitExponent,
  parseCompanyPolicies,
  parseMinorInput,
  vendorDashboard,
  type CompanyEntry,
  type CompanyEntryRow,
} from '../src';

let n = 0;
const entry = (
  over: Partial<CompanyEntryRow> & { entry_kind: string; amount: string },
): CompanyEntry => {
  n += 1;
  return companyEntryFromRow({
    id: `e${n}`,
    group_id: 'g',
    member_id: 'm1',
    currency: 'INR',
    occurred_on: '2026-10-05',
    created_at: '2026-10-05T10:00:00Z',
    ...over,
  });
};

describe('amount typing', () => {
  it('C1100 "1,500" is read as 1500', () => {
    expect(parseMinorInput('1,500', 'INR')).toBe(150000n);
  });
  // Observed: sanitiseMinorInput strips every non 0-9 char, so Arabic-Indic digits read as 0.
  it('C1102 [FAIL] Arabic-Indic digits "١٥٠٠" read as 1500', () => {
    expect(parseMinorInput('١٥٠٠', 'INR')).toBe(150000n);
  });
  it('C1103 [FAIL] Devanagari digits "१५००" read as 1500', () => {
    expect(parseMinorInput('१५००', 'INR')).toBe(150000n);
  });
  it('Arabic decimal separator "١٢٫٥٠" reads as 12.50', () => {
    expect(parseMinorInput('١٢٫٥٠', 'INR')).toBe(1250n);
  });
});

describe('import phone formats', () => {
  it('C1131 phone formats by region normalise via the same helper used in import and add', async () => {
    const { normalisePhoneInRegion } = await import('../src');
    expect(normalisePhoneInRegion('+91 98765 43210', null)).toBe('+919876543210');
    expect(normalisePhoneInRegion('+971 50 123 4567', null)).toBe('+971501234567');
    expect(normalisePhoneInRegion('+44 7700 900123', null)).toBe('+447700900123');
    expect(normalisePhoneInRegion('+1 415 555 2671', null)).toBe('+14155552671');
    expect(normalisePhoneInRegion('+61 412 345 678', null)).toBe('+61412345678');
    expect(normalisePhoneInRegion('9876543210', '+91')).toBe('+919876543210');
  });
  it('C1132 UK 07700 900123 stored as +44 7700 900123', async () => {
    const { normalisePhoneInRegion } = await import('../src');
    expect(normalisePhoneInRegion('07700 900123', '+44')).toBe('+447700900123');
  });
});

describe('distance units', () => {
  it('C1137 mileage money is per entry (rate is per unit), so mixed km/mi never sum a distance', () => {
    const km = entry({
      entry_kind: 'expense',
      amount: String(mileageAmount('10', 800n)),
      calc_mode: 'distance_rate',
      distance_km: '10',
      distance_unit: 'km',
    });
    const mi = entry({
      entry_kind: 'expense',
      amount: String(mileageAmount('10', 1300n)),
      calc_mode: 'distance_rate',
      distance_km: '10',
      distance_unit: 'mi',
    });
    const s = companyStatement([km, mi], { memberId: 'm1', from: '2026-10-01', to: '2026-10-31' });
    expect(s.totals.expenses).toBe(8000n + 13000n);
    expect(formatDistance(1000n, 'km')).toBe('10 km');
    expect(formatDistance(1000n, 'mi')).toBe('10 mi');
    expect(s.totals.distance).toEqual({ km: 1000n, mi: 1000n });
  });
  it('C1136 default unit by region (core half)', () => {
    for (const c of ['IN', 'AE', 'AU']) expect(defaultDistanceUnit(c)).toBe('km');
    for (const c of ['US', 'GB']) expect(defaultDistanceUnit(c)).toBe('mi');
  });
});

describe('currency symbols', () => {
  it('C1141 SAR, QAR, OMR, KWD: symbol/code shown and decimals right', () => {
    for (const c of ['SAR', 'QAR', 'OMR', 'KWD'])
      expect(currencySymbol(c, 'en-US').length).toBeGreaterThan(0);
    expect(minorUnitExponent('KWD')).toBe(3);
    expect(minorUnitExponent('OMR')).toBe(3);
    expect(minorUnitExponent('SAR')).toBe(2);
    expect(minorUnitExponent('QAR')).toBe(2);
    expect(parseMinorInput('1.234', 'KWD')).toBe(1234n);
  });
});

describe('scale (core half)', () => {
  const big = (count: number, members = 1): CompanyEntry[] =>
    Array.from({ length: count }, (_, i) =>
      entry({
        entry_kind: i % 3 === 0 ? 'advance' : 'expense',
        amount: String(1000 + (i % 50)),
        member_id: `m${i % members}`,
        occurred_on: `2026-10-${String((i % 28) + 1).padStart(2, '0')}`,
        category: 'fuel',
      }),
    );
  const ms = (fn: () => void) => {
    const t = performance.now();
    fn();
    return performance.now() - t;
  };
  it('C1209 10,000 entries: summary totals correct and fast (core half of Payments)', () => {
    const e = big(10000, 20);
    let sum: ReturnType<typeof companySummary>;
    const t = ms(() => (sum = companySummary(e, { from: '2026-10-01', to: '2026-10-31' })));
    const adv = e.filter((x) => x.kind === 'advance').reduce((a, x) => a + x.amount, 0n);
    const exp = e.filter((x) => x.kind === 'expense').reduce((a, x) => a + x.amount, 0n);
    expect(sum!.totals.advances).toBe(adv);
    expect(sum!.totals.expenses).toBe(exp);
    expect(t).toBeLessThan(2000);
  });
  it('C1210 10,000 entries: dashboardStats under 200 ms', () => {
    const e = big(10000, 20);
    const ids = Array.from({ length: 20 }, (_, i) => `m${i}`);
    dashboardStats(e, ids, '2026-10-15');
    const t = ms(() => dashboardStats(e, ids, '2026-10-15'));
    expect(t).toBeLessThan(200);
  });
  it('C1210 statements for 20 people under 200 ms', () => {
    const e = big(10000, 20);
    const t = ms(() => companySummary(e, { from: '2026-10-01', to: '2026-10-31' }));
    expect(t).toBeLessThan(200);
  });
  it('C1213 one worker with 3,000 entries: statement running balance correct', () => {
    const e = big(3000, 1);
    const s = companyStatement(e, { memberId: 'm0', from: '2026-10-01', to: '2026-10-31' });
    const last = s.rows[s.rows.length - 1]!;
    expect(s.rows).toHaveLength(3000);
    expect(last.running).toBe(s.closing);
    const exp = e.filter((x) => x.kind === 'expense').reduce((a, x) => a + x.amount, 0n);
    const adv = e.filter((x) => x.kind === 'advance').reduce((a, x) => a + x.amount, 0n);
    expect(s.closing).toBe(exp - adv);
  });
  it('C1214 200 vendors with 5,000 lines: dashboard under 1 s', () => {
    const vendors = Array.from(
      { length: 200 },
      (_, i) => ({ id: `v${i}`, name: `V${i}` }) as never,
    );
    const lines = Array.from({ length: 5000 }, (_, i) => ({
      id: `l${i}`,
      vendorId: `v${i % 200}`,
      kind: i % 4 === 0 ? 'payment' : 'bill',
      status: 'approved',
      amount: 1000n,
      occurredOn: '2026-10-05',
      dueOn: null,
      createdAt: '2026-10-05T10:00:00Z',
      deleted: false,
    })) as never;
    const t = ms(() => vendorDashboard(vendors, lines, '2026-10-20'));
    expect(t).toBeLessThan(1000);
  });
  it('C1223 policy rules at 500 rules: parse and evaluate without lag', () => {
    const rules = Array.from({ length: 500 }, (_, i) => ({
      id: `r${i}`,
      type: 'period_limit',
      target: 'fuel',
      period: 'month',
      limitMinor: String(1000000 + i),
      effect: 'warn',
    }));
    const pol = parseCompanyPolicies({ version: 1, rules });
    expect(pol.rules).toHaveLength(500);
    const e = big(2000, 1);
    const t = ms(() =>
      evaluateCompanyPolicies(
        {
          memberId: 'm0',
          kind: 'expense',
          category: 'fuel',
          amount: 5000n,
          occurredOn: '2026-10-05',
        },
        e,
        pol,
        { hasReceipt: true },
      ),
    );
    expect(t).toBeLessThan(1000);
  });
});
