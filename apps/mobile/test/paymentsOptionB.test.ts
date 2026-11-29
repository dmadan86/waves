import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { paymentQuickActions, signedAmount } from '../src/lib/paymentRows';

describe('Payments quick actions', () => {
  it('shows all four, in order, when bills are allowed', () => {
    expect(paymentQuickActions({ canDocs: true })).toEqual([
      'payWages',
      'addExpense',
      'recordBill',
      'giveMoney',
    ]);
  });
  it('hides Record bill when the viewer cannot use documents', () => {
    expect(paymentQuickActions({ canDocs: false })).toEqual([
      'payWages',
      'addExpense',
      'giveMoney',
    ]);
  });
});

describe('signedAmount', () => {
  it('prefixes + for money in and a real minus for money out', () => {
    expect(signedAmount(true, '₹5,000.00')).toBe('+₹5,000.00');
    expect(signedAmount(false, '₹5,000.00')).toBe('−₹5,000.00');
  });
});

describe('Payments tab (Option B)', () => {
  const src = readFileSync(
    join(process.cwd(), 'src/components/company/bar/CompanyPayments.tsx'),
    'utf8',
  );
  it('uses the standard SummaryCard hero, not its own gradient', () => {
    expect(src).toMatch(/<SummaryCard/);
    expect(src).not.toMatch(/LinearGradient/);
  });
  it('signed amount chips use the soft money colours', () => {
    expect(src).toMatch(/positiveSoft/);
    expect(src).toMatch(/negativeSoft/);
  });
});
