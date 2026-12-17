import { describe, it, expect } from 'vitest';
import { parseMoney } from '@/data/activity';
describe('activity amount parsing', () => {
  it('accepts integer strings with currency and safely rejects malformed payloads', () => {
    expect(parseMoney({ amount: ' 123 ', currency: 'USD' })).toEqual({
      amount: 123n,
      currency: 'USD',
    });
    expect(parseMoney({ amount: '-5' })).toEqual({ amount: -5n, currency: 'INR' });
    expect(parseMoney({ amount: 'nope' })).toBeNull();
    expect(parseMoney({ amount: 5 })).toBeNull();
  });
});
