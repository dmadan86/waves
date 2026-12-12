import { describe, expect, it } from 'vitest';

import { bytesLabel, delivered, pct, trendDays } from '../src/lib/usageSync';

describe('usageSync helpers', () => {
  it('delivered is sent less pending, never negative', () => {
    expect(delivered(10, 3)).toBe(7);
    expect(delivered(2, 5)).toBe(0);
  });
  it('pct is a whole percent, 0 with nothing to divide by', () => {
    expect(pct(1, 3)).toBe(33);
    expect(pct(5, 0)).toBe(0);
  });
  it('bytesLabel scales', () => {
    expect(bytesLabel(512)).toBe('512 B');
    expect(bytesLabel(2048)).toBe('2.0 KB');
    expect(bytesLabel(5 * 1024 * 1024)).toBe('5.0 MB');
  });
  it('trendDays trims the day', () => {
    expect(trendDays([{ day: '2026-12-01T00:00:00Z', x: 1 }])).toEqual([
      { day: '2026-12-01', x: 1 },
    ]);
  });
});
