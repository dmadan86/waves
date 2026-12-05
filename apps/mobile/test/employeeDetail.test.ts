import { leaveBalance } from '@waves/core';
import { describe, expect, it } from 'vitest';

import {
  hasHistory,
  isWeekend,
  monthCells,
  monthCounts,
  shiftMonth,
} from '../src/data/employeeDetail';

const mark = (status: 'present' | 'half' | 'absent') => ({ status }) as never;

describe('employee detail helpers', () => {
  it('counts a month by status, leap February included', () => {
    const marks = new Map([
      ['m1|2028-02-29', mark('present')],
      ['m1|2028-02-01', mark('half')],
      ['m1|2028-03-01', mark('absent')],
      ['m2|2028-02-02', mark('absent')],
    ]);
    expect(monthCounts(marks, 'm1', '2028-02')).toEqual({
      present: 1,
      half: 1,
      absent: 0,
      daysInMonth: 29,
    });
  });

  it('lays a month out from the chosen first weekday', () => {
    // 2026-12-01 is a Tuesday.
    const sun = monthCells('2026-12', 0);
    expect(sun.slice(0, 3)).toEqual([null, null, '2026-12-01']);
    expect(sun).toHaveLength(2 + 31);
    expect(monthCells('2026-12', 1).slice(0, 2)).toEqual([null, '2026-12-01']);
    expect(monthCells('2026-12', 2)[0]).toBe('2026-12-01');
    expect(monthCells('2028-02', 0).at(-1)).toBe('2028-02-29');
  });

  it('leave available is earned minus taken', () => {
    const b = leaveBalance({
      rule: { accrualPerMonth: 1, annualCap: null, carryForward: false, carryForwardCap: null },
      joinedOn: '2026-01-01',
      asOf: '2026-03-10',
      uses: [{ startDay: '2026-02-02', endDay: '2026-02-02', halfDay: false, status: 'approved' }],
    });
    expect(b.carriedIn + b.accrued - b.used).toBe(2);
    expect(b.balance).toBe(2);
  });

  it('paints Saturday and Sunday as weekend', () => {
    expect([0, 1, 5, 6].map(isWeekend)).toEqual([true, false, false, true]);
  });

  it('shifts months across year ends', () => {
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
  });

  it('sees history in marks but not in nothing', () => {
    const marks = new Map([['m1|2026-10-01', mark('present')]]);
    expect(hasHistory('m1', [], marks, [])).toBe(true);
    expect(hasHistory('m2', [], marks, [])).toBe(false);
  });
});
