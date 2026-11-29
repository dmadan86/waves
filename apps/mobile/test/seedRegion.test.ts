import { describe, expect, it } from 'vitest';

import { shouldSeedRegion } from '@/lib/seedRegionPure';

const now = Date.parse('2026-11-30T12:00:00Z');
describe('shouldSeedRegion', () => {
  it('seeds a fresh account with no country', () => {
    expect(
      shouldSeedRegion({ countryCode: null, accountCreatedAt: '2026-11-30T10:00:00Z', now }),
    ).toBe(true);
  });
  it('never overwrites a country', () => {
    expect(
      shouldSeedRegion({ countryCode: 'IN', accountCreatedAt: '2026-11-30T10:00:00Z', now }),
    ).toBe(false);
  });
  it('leaves old accounts alone', () => {
    expect(
      shouldSeedRegion({ countryCode: null, accountCreatedAt: '2026-10-01T10:00:00Z', now }),
    ).toBe(false);
  });
});
