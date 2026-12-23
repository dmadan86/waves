import { describe, expect, it } from 'vitest';

import { companyPeriodRange } from '../src/company/period';

describe('companyPeriodRange', () => {
  it('cuts this month and last month, across a year end and a leap February', () => {
    expect(companyPeriodRange('month', '2026-10-28')).toEqual({
      from: '2026-10-01',
      to: '2026-10-31',
    });
    expect(companyPeriodRange('last', '2026-10-28')).toEqual({
      from: '2026-09-01',
      to: '2026-09-30',
    });
    expect(companyPeriodRange('last', '2027-01-05')).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
    });
    expect(companyPeriodRange('last', '2028-03-01')).toEqual({
      from: '2028-02-01',
      to: '2028-02-29',
    });
  });
  it('all time spans everything', () => {
    const { from, to } = companyPeriodRange('all', '2026-10-28');
    expect('2026-10-28' >= from && '2026-10-28' <= to).toBe(true);
  });
});
