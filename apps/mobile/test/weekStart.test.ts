import { describe, expect, it } from 'vitest';

import { firstWeekday } from '../src/lib/weekStart';

describe('firstWeekday', () => {
  it('follows the region: Sunday in US and India, Monday in UK and Australia', () => {
    expect(firstWeekday('en-US', null)).toBe(0);
    expect(firstWeekday('en-IN', null)).toBe(0);
    expect(firstWeekday('en-GB', null)).toBe(1);
    expect(firstWeekday('en-AU', null)).toBe(1);
  });
  it('uses the device country when the locale has no region', () => {
    expect(firstWeekday('en', 'GB')).toBe(1);
    expect(firstWeekday('en', 'US')).toBe(0);
  });
  it('answers the same with no engine week data, as on the phone', () => {
    const engine = Intl as unknown as { Locale: unknown };
    const real = engine.Locale;
    engine.Locale = undefined;
    try {
      // The UAE moved to a Monday week; the old local table still opened it on Saturday.
      expect(firstWeekday('ar', 'AE')).toBe(1);
      expect(firstWeekday('ar', 'SA')).toBe(0);
      expect(firstWeekday('ar', 'EG')).toBe(6);
      expect(firstWeekday('en-IN', null)).toBe(0);
    } finally {
      engine.Locale = real;
    }
  });
});
