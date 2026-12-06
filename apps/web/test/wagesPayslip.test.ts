import { describe, expect, it } from 'vitest';

import { renderPayslipHtml, syncedSlip } from '../src/lib/company/wagesPayslip';

const labels = {
  title: 'Payslip',
  employee: 'Employee',
  period: 'Period',
  paidOn: 'Paid on',
  days: 'Days',
  wages: 'Wages',
  allowances: 'Allowances',
  gross: 'Gross',
  advanceCut: 'Advance',
  deductions: 'Deductions',
  net: 'Net pay',
  paidNow: 'Paid now',
  stillDue: 'Still due',
  footer: 'foot',
};
const fmt = { money: (m: bigint) => `Rs ${m}`, date: (d: string) => d };
const base = {
  companyName: 'A & B <Co>',
  employeeName: 'Ravi',
  periodStart: '2026-12-01',
  periodEnd: '2026-12-07',
  paidOn: '2026-12-07',
  wages: 100n,
  allowances: 0n,
  gross: 100n,
  advanceCut: 0n,
  deductions: 0n,
  net: 100n,
};

describe('payslip html', () => {
  it('always shows Net, hides Paid now when equal and Still due when zero, escapes text', () => {
    const html = renderPayslipHtml({ ...base, paidNow: 100n, stillDue: 0n }, labels, fmt);
    expect(html).toContain('Net pay');
    expect(html).not.toContain('Paid now');
    expect(html).not.toContain('Still due');
    expect(html).toContain('A &amp; B &lt;Co&gt;');
  });
  it('shows Paid now and Still due after a part payment', () => {
    const html = renderPayslipHtml({ ...base, paidNow: 60n, stillDue: 40n }, labels, fmt);
    expect(html).toContain('Paid now');
    expect(html).toContain('Rs 60');
    expect(html).toContain('Still due');
    expect(html).toContain('Rs 40');
  });
  it('rtl sets dir', () => {
    expect(renderPayslipHtml(base, labels, { ...fmt, lang: 'ar', rtl: true })).toContain(
      'dir="rtl"',
    );
  });
});

describe('syncedSlip', () => {
  const slip = { id: 'e1', memberId: 'm1', start: '2026-12-01', end: '2026-12-07' };
  const slips = new Map([['e1', slip]]);
  const range = { start: '2026-12-01', end: '2026-12-07' };
  it('needs a synced, live entry in the period', () => {
    expect(syncedSlip(slips, 'm1', range, [{ id: 'e1' }])).toBe(slip);
    expect(syncedSlip(slips, 'm1', range, [{ id: 'e1', pending: true }])).toBeUndefined();
    expect(syncedSlip(slips, 'm1', range, [])).toBeUndefined();
    expect(syncedSlip(slips, 'm2', range, [{ id: 'e1' }])).toBeUndefined();
    expect(
      syncedSlip(slips, 'm1', { start: '2026-12-08', end: '2026-12-14' }, [{ id: 'e1' }]),
    ).toBeUndefined();
  });
});
