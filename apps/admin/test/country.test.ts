import { describe, expect, it } from 'vitest';

import { countryLabel } from '@/lib/country';

describe('countryLabel', () => {
  it('adds the flag and the English name', () => {
    expect(countryLabel('JO')).toBe('🇯🇴 Jordan');
    expect(countryLabel('us')).toBe('🇺🇸 United States');
  });
  it('returns null with no usable code', () => {
    expect(countryLabel(null)).toBeNull();
    expect(countryLabel('')).toBeNull();
    expect(countryLabel('USA')).toBeNull();
  });
});
