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
});
