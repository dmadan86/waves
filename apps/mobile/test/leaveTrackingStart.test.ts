import { describe, expect, it } from 'vitest';

import { startsBeforeTracking } from '../src/lib/leaveTracking';

describe('startsBeforeTracking', () => {
  const type = { startsOn: '2026-11-28', allowOverdraw: false };
  it('refuses leave before the tracking day', () => {
    expect(startsBeforeTracking(type, '2026-10-12')).toBe(true);
    expect(startsBeforeTracking(type, '2026-11-28')).toBe(false);
  });
  it('allows it when the owner lets leave go over balance', () => {
    expect(startsBeforeTracking({ ...type, allowOverdraw: true }, '2026-10-12')).toBe(false);
  });
});
