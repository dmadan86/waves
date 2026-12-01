import { beforeEach, describe, expect, it, vi } from 'vitest';

import { demoExpenses, demoGroupRow, demoSettlements } from '../src/demo/fixtures';

let currency = 'INR';
vi.mock('@/i18n', () => ({
  deviceDefaultCurrency: () => currency,
  deviceCountry: () => 'US',
}));

describe('demo trip follows the phone currency', () => {
  beforeEach(() => {
    currency = 'INR';
  });

  it.each(['INR', 'USD', 'GBP', 'AUD', 'AED', 'EUR', 'SGD'])('balances in %s', (code) => {
    currency = code;
    const group = demoGroupRow().default_currency;
    expect(group).toBe(['SGD'].includes(code) ? 'INR' : code);
    for (const e of demoExpenses()) {
      const v = e.currentVersion!;
      const total = BigInt(v.amount);
      expect(v.payers.reduce((n, p) => n + BigInt(p.amount), 0n)).toBe(total);
      expect(v.shares.reduce((n, s) => n + BigInt(s.amount), 0n)).toBe(total);
      if (v.currency !== group) {
        expect(v.fx?.to).toBe(group);
        expect(v.fx?.from).toBe(v.currency);
      }
    }
    expect(demoSettlements()[0]!.currency).toBe(group);
  });

  it('names no UPI outside India', () => {
    currency = 'USD';
    expect(demoSettlements()[0]!.method).toBe('bank');
    expect(demoExpenses().some((e) => e.currentVersion?.payment_method === 'upi')).toBe(false);
  });
});
