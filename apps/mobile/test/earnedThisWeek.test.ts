import { describe, expect, it } from 'vitest';

import { earnedThisWeek } from '../src/lib/earnedThisWeek';

const mark = (
  day: string,
  status: 'present' | 'half' | 'absent' = 'present',
  extra: { hours?: string; otHours?: string } = {},
) => ({ memberId: 'me', day, status, ...extra });

const base = {
  memberId: 'me',
  currency: 'INR' as const,
  rule: { holidays: [], leave: [], paidHolidays: false, paidLeave: false },
  today: '2026-12-06', // a Sunday
  firstWeekday: 1,
};

describe('earnedThisWeek', () => {
  it('uses the company default rate when the person has none, and starts the week on the first weekday', () => {
    const r = earnedThisWeek({
      ...base,
      saved: {},
      dailyRate: 50000n,
      marks: [mark('2026-11-29'), mark('2026-11-30'), mark('2026-12-06')],
    });
    expect(r).toEqual({ kind: 'days', days: '2', amount: 100000n });
  });

  it('counts half days, paid holidays and paid leave like the wage run', () => {
    const r = earnedThisWeek({
      ...base,
      saved: { payType: 'daily', payAmountMinor: '100000' },
      dailyRate: 100000n,
      rule: {
        holidays: [{ id: 'h', name: 'x', startDay: '2026-12-02', endDay: '2026-12-02' }],
        leave: [
          {
            id: 'l',
            memberId: 'me',
            status: 'approved',
            kind: 'casual',
            startDay: '2026-12-03',
            endDay: '2026-12-03',
            halfDay: false,
          },
        ],
        paidHolidays: true,
        paidLeave: true,
      } as never,
      marks: [mark('2026-11-30', 'half')],
    });
    expect(r).toEqual({ kind: 'days', days: '2.5', amount: 250000n });
  });

  it('adds hours and overtime for hourly pay', () => {
    const r = earnedThisWeek({
      ...base,
      saved: { payType: 'hourly', hourlyRateMinor: '10000', otRateMinor: '15000' },
      dailyRate: 0n,
      marks: [mark('2026-12-01', 'present', { hours: '8', otHours: '2' })],
    });
    expect(r).toEqual({ kind: 'hours', hours: '8', amount: 110000n });
  });

  it('is null for salaried pay, no rate, or nothing worked', () => {
    const marks = [mark('2026-12-01')];
    expect(
      earnedThisWeek({
        ...base,
        saved: { payType: 'monthly', payAmountMinor: '5' },
        dailyRate: 1n,
        marks,
      }),
    ).toBeNull();
    expect(earnedThisWeek({ ...base, saved: {}, dailyRate: 0n, marks })).toBeNull();
    expect(earnedThisWeek({ ...base, saved: {}, dailyRate: 100n, marks: [] })).toBeNull();
  });
});
