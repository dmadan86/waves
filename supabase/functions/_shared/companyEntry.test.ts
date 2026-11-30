import { describe, expect, it } from 'vitest';

import { checkCompanyEntry, isRealDay } from './companyEntry.ts';

describe('company entry checks', () => {
  it('knows real days from impossible ones', () => {
    expect(isRealDay('2026-02-28')).toBe(true);
    expect(isRealDay('2028-02-29')).toBe(true);
    expect(isRealDay('2026-02-30')).toBe(false);
    expect(isRealDay('26-1-1')).toBe(false);
  });
  it('refuses an impossible date with a friendly code', () => {
    expect(() => checkCompanyEntry('claim', { occurredOn: '2026-02-30' }, true)).toThrow(
      /real date/,
    );
  });
  it('refuses a zero plain claim but allows zero where the database does', () => {
    expect(() => checkCompanyEntry('claim', { amount: '0' }, true)).toThrow(/more than zero/);
    expect(() =>
      checkCompanyEntry('claim', { amount: '0', calcMode: 'days_rate' }, true),
    ).not.toThrow();
    expect(() => checkCompanyEntry('wage_payment', { amount: '0' }, true)).not.toThrow();
    expect(() => checkCompanyEntry('', { amount: '0' }, false)).not.toThrow();
  });
});
