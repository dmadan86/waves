import { describe, expect, it } from 'vitest';

import { indianFormats } from '@/lib/indianFormats';

describe('indianFormats', () => {
  it('follows the business currency', () => {
    expect(indianFormats('INR', false)).toBe(true);
    expect(indianFormats('USD', false)).toBe(false);
  });
  it('keeps the phone region rule', () => {
    expect(indianFormats('USD', true)).toBe(true);
    expect(indianFormats(null, true)).toBe(true);
  });
  it('is off with neither', () => {
    expect(indianFormats(undefined, false)).toBe(false);
  });
});
