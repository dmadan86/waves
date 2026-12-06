import { describe, expect, it } from 'vitest';
import { earnedThisWeek } from '../src/lib/earnedThisWeek';

const mark = (day: string, status: 'present' | 'half' | 'absent' = 'present', hours?: string) => ({
  memberId: 'me',
  day,
  status,
  hours,
});

describe('earnedThisWeek', () => {
  it('uses the latest week start and excludes earlier marks', () => {
    const result = earnedThisWeek({
      memberId: 'me',
      payType: 'daily',
      payAmountMinor: '1000',
      marks: [mark('2026-11-29'), mark('2026-11-30'), mark('2026-12-06')],
      today: '2026-12-06',
      firstWeekday: 1,
    });
    expect(result).toEqual({ kind: 'days', days: '2', amount: 2000n });
  });
  it('rounds half days with the wage run allowance rule', () => {
    expect(
      earnedThisWeek({
        memberId: 'me',
        payType: 'daily',
        payAmountMinor: '101',
        marks: [mark('2026-12-06', 'half')],
        today: '2026-12-06',
        firstWeekday: 0,
      }),
    ).toEqual({ kind: 'days', days: '0.5', amount: 51n });
  });
  it('sums worked hours and uses wage run rate rounding', () => {
    expect(
      earnedThisWeek({
        memberId: 'me',
        payType: 'hourly',
        hourlyRateMinor: '101',
        marks: [mark('2026-12-06', 'present', '2.5'), mark('2026-12-06', 'half', '1.25')],
        today: '2026-12-06',
        firstWeekday: 0,
      }),
    ).toEqual({ kind: 'hours', hours: '3.75', amount: 379n });
  });
  it('returns null for missing rates, unsupported pay, or no qualifying marks', () => {
    const base = {
      memberId: 'me',
      marks: [mark('2026-11-30')],
      today: '2026-12-06',
      firstWeekday: 1,
    };
    expect(earnedThisWeek({ ...base, payType: 'daily' })).toBeNull();
    expect(earnedThisWeek({ ...base, payType: 'weekly', payAmountMinor: '1000' })).toBeNull();
    expect(
      earnedThisWeek({ ...base, payType: 'daily', payAmountMinor: '1000', marks: [] }),
    ).toBeNull();
    expect(
      earnedThisWeek({
        ...base,
        payType: 'daily',
        payAmountMinor: '1000',
        marks: [mark('2026-12-06', 'absent')],
      }),
    ).toBeNull();
  });
});
