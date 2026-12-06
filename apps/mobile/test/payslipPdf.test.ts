import { describe, expect, it } from 'vitest';
import { renderPayslipHtml, type PayslipData, type PayslipLabels } from '../src/lib/payslipPdf';

const labels: PayslipLabels = {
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
  footer: '<confidential>',
};
const data: PayslipData = {
  companyName: '<Company>',
  logoUrl: 'https://example.com/logo?a=1&b=2',
  employeeName: '<Worker>',
  employeeId: 'id"1',
  periodStart: '2026-12-01',
  periodEnd: '2026-12-07',
  paidOn: '2026-12-08',
  wages: 1000n,
  allowances: 0n,
  gross: 1000n,
  advanceCut: 0n,
  deductions: 0n,
  net: 1000n,
};
const html = (value = data) =>
  renderPayslipHtml(value, labels, { money: (minor) => `${minor} <₹`, date: (iso) => iso });

describe('payslip PDF', () => {
  it('escapes text, formatted values, and logo attributes', () => {
    const result = html();
    expect(result).not.toContain('<Company>');
    expect(result).toContain('&lt;Worker&gt;');
    expect(result).toContain('id&quot;1');
    expect(result).toContain('1000 &lt;₹');
    expect(result).toContain('logo?a=1&amp;b=2');
    expect(result).toContain('&lt;confidential&gt;');
  });
  it('sets lang and dir from the locale', () => {
    const rtl = renderPayslipHtml(data, labels, {
      money: String,
      date: String,
      lang: 'ar',
      rtl: true,
    });
    expect(rtl).toContain('<html lang="ar" dir="rtl">');
    expect(html()).toContain('<html lang="en" dir="ltr">');
  });
  it('hides zero rows while always showing gross and net', () => {
    const result = html();
    expect(result).not.toContain('>Allowances<');
    expect(result).not.toContain('>Advance<');
    expect(result).not.toContain('>Deductions<');
    expect(result).toContain('>Gross<');
    expect(result).toContain('>Net pay<');
  });
});
