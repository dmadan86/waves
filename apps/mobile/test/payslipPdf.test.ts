import { describe, expect, it } from 'vitest';
import {
  payslipFileName,
  renderPayslipHtml,
  type PayslipData,
  type PayslipLabels,
} from '../src/lib/payslipPdf';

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
  paidNow: 'Paid now',
  stillDue: 'Still due',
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
  it('shows paid now and still due only when a part payment differs from net', () => {
    const part = html({ ...data, net: 1000n, paidNow: 600n, stillDue: 400n });
    expect(part).toContain('>Net pay<');
    expect(part).toContain('>Paid now<');
    expect(part).toContain('>Still due<');
    const full = html({ ...data, paidNow: 1000n, stillDue: 0n });
    expect(full).not.toContain('>Paid now<');
    expect(full).not.toContain('>Still due<');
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

describe('payslipFileName', () => {
  it('names the file for the person and period', () => {
    expect(payslipFileName('Payslip', 'A Staff', '2026-12-01')).toBe(
      'Payslip A Staff 2026-12-01.pdf',
    );
  });
  it('drops characters a file name cannot hold', () => {
    expect(payslipFileName('Payslip', 'Ravi / Kumar', '2026-12-01')).toBe(
      'Payslip Ravi Kumar 2026-12-01.pdf',
    );
  });
});
