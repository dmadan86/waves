import { describe, expect, it } from 'vitest';

import {
  advanceLeft,
  capitalPermille,
  dayBreakdown,
  firstWeekday,
  upcomingLeave,
  vsLastMonth,
} from '../src/lib/company/homeMath';

describe('company home math', () => {
  it('compares paid with last month in whole percent, exactly', () => {
    expect(vsLastMonth(150n, 100n)).toEqual({ dir: 'up', pct: 50 });
    expect(vsLastMonth(50n, 100n)).toEqual({ dir: 'down', pct: 50 });
    expect(vsLastMonth(100n, 0n)).toBeNull();
    expect(vsLastMonth(100n, 100n)).toBeNull();
    expect(vsLastMonth(10n ** 18n + 1n, 10n ** 18n)).toBeNull();
  });
  it('never shows a negative advance left', () => {
    expect(advanceLeft(1000n, 300n, 200n)).toBe(500n);
    expect(advanceLeft(100n, 300n, 0n)).toBe(0n);
  });
  it('clamps the capital bar', () => {
    expect(capitalPermille(250n, 1000n)).toBe(250);
    expect(capitalPermille(-5n, 1000n)).toBe(0);
    expect(capitalPermille(5000n, 1000n)).toBe(1000);
    expect(capitalPermille(5n, 0n)).toBe(0);
  });
  it('splits a day into present, leave, absent and unmarked', () => {
    const marks = new Map([
      ['a|2026-12-07', { status: 'present' as const }],
      ['b|2026-12-07', { status: 'absent' as const }],
      ['c|2026-12-07', { status: 'half' as const }],
    ]);
    const leave = [
      { memberId: 'd', startDay: '2026-12-06', endDay: '2026-12-08', status: 'approved' },
      { memberId: 'e', startDay: '2026-12-06', endDay: '2026-12-08', status: 'pending' },
    ];
    expect(dayBreakdown(['a', 'b', 'c', 'd', 'e'], marks, leave, '2026-12-07')).toEqual({
      present: 2,
      absent: 1,
      leave: 1,
      unmarked: 1,
    });
  });
  it('lists upcoming leave soonest first within a horizon', () => {
    const l = (id: string, s: string, e: string, status = 'approved') => ({
      id,
      memberId: 'm',
      startDay: s,
      endDay: e,
      status,
    });
    const rows = upcomingLeave(
      [
        l('x', '2026-12-25', '2026-12-26'),
        l('y', '2026-12-08', '2026-12-09'),
        l('z', '2026-12-01', '2026-12-02'),
        l('r', '2026-12-08', '2026-12-08', 'rejected'),
      ],
      '2026-12-07',
      { withinDays: 14 },
    );
    expect(rows.map((r) => r.id)).toEqual(['y']);
  });
  it('has a weekday', () => {
    expect(firstWeekday('en-IN')).toBeGreaterThanOrEqual(0);
  });
});
