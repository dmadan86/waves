import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/waves', () => ({ supabase: {}, waves: {} }));

import { fxFromText, groupAmountOf } from '../src/lib/expenseFx';
import { shortDate } from '../src/lib/dateFormat';
import { signedMoney } from '../src/lib/money';

const now = new Date('2026-12-07T10:00:00Z');

describe('shortDate', () => {
  it('says "Dec 5" or "5 Dec" by locale, never ISO or 12/5/2026', () => {
    expect(shortDate('2026-12-05', 'en-US', now)).toBe('Dec 5');
    expect(shortDate('2026-12-05', 'en-GB', now)).toBe('5 Dec');
    expect(shortDate('2026-12-05T08:00:00Z', 'en-US', now)).toMatch(/^Dec [45]$/);
  });

  it('adds the year only when it is not this one', () => {
    expect(shortDate('2025-03-09', 'en-US', now)).toBe('Mar 9, 2025');
  });

  it('hands back text it cannot read', () => {
    expect(shortDate('soon', 'en-US', now)).toBe('soon');
  });
});

describe('signedMoney', () => {
  it('uses the locale sign for gains and losses', () => {
    expect(signedMoney(26763n, 'USD', 'en-US')).toBe('+$267.63');
    expect(signedMoney(-1500n, 'USD', 'en-US')).toBe('-$15.00');
  });
});

describe('groupAmountOf', () => {
  const eurToInr = fxFromText('90', 'EUR', 'INR');

  it('converts at a rate that describes the pair', () => {
    expect(groupAmountOf(1000n, 'EUR', 'INR', eurToInr)).toBe(90000n);
  });

  it('shows nothing for a rate of another pair, instead of a wrong figure or a crash', () => {
    expect(groupAmountOf(1000n, 'EUR', 'USD', eurToInr)).toBeNull();
    expect(groupAmountOf(1000n, 'GBP', 'INR', eurToInr)).toBeNull();
  });

  it('shows nothing for a bill already in the group currency or without a rate', () => {
    expect(groupAmountOf(1000n, 'INR', 'INR', eurToInr)).toBeNull();
    expect(groupAmountOf(1000n, 'EUR', 'INR', null)).toBeNull();
  });
});
