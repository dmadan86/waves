import { describe, expect, it } from 'vitest';

import { entryDayLimits } from '../src/lib/companyEntryDays';

describe('entryDayLimits', () => {
  it('keeps a non-owner within 92 days back to today, as the server does', () => {
    expect(entryDayLimits('2026-11-29', false)).toEqual({ min: '2026-08-29', max: '2026-11-29' });
  });
  it('leaves the owner unbounded', () => {
    expect(entryDayLimits('2026-11-29', true)).toEqual({});
  });
});
