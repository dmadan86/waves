import type { FxRecord } from '@waves/core';
import { describe, expect, it } from 'vitest';

import { fxView, matchesRowFilter } from '@/lib/expenseRowTools';

const v = { payers: [{ member_id: 'a' }], shares: [{ member_id: 'a' }, { member_id: 'b' }] };

describe('row filter', () => {
  it('mine is payer or sharer, others is the rest, all is everything', () => {
    expect(matchesRowFilter('mine', v, 'b')).toBe(true);
    expect(matchesRowFilter('mine', v, 'c')).toBe(false);
    expect(matchesRowFilter('others', v, 'c')).toBe(true);
    expect(matchesRowFilter('others', v, 'a')).toBe(false);
    expect(matchesRowFilter('all', v, null)).toBe(true);
    expect(matchesRowFilter('mine', v, null)).toBe(false);
  });
});

describe('fxView', () => {
  const fx: FxRecord = {
    num: '9125',
    den: '100',
    from: 'EUR',
    to: 'INR',
    ts: '2026-01-01',
    source: 'manual',
  };
  it('converts exactly and words the rate', () => {
    const r = fxView(1000n, 'EUR', 'INR', fx);
    expect(r?.currency).toBe('INR');
    expect(r?.minor).toBe(91250n);
    expect(r?.rate).toBe('1 EUR = 91.25 INR');
  });
  it('is null for same currency or no rate', () => {
    expect(fxView(1000n, 'INR', 'INR', fx)).toBeNull();
    expect(fxView(1000n, 'EUR', 'INR', null)).toBeNull();
  });
});
