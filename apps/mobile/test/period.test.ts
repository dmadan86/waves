import { describe, expect, it } from 'vitest';

import {
  containsDay,
  daysIn,
  isSelectable,
  monthsOf,
  periodLabel,
  periodOf,
  previousPeriod,
  shiftPeriod,
} from '../src/lib/period';

const MON = 1;
const SUN = 0;

describe('periodOf', () => {
  it('a day is itself', () => {
    expect(periodOf('day', '2026-11-29', MON)).toEqual({
      kind: 'day',
      from: '2026-11-29',
      to: '2026-11-29',
    });
  });
  it('a week begins on the given weekday', () => {
    // 29 Nov 2026 is a Sunday.
    expect(periodOf('week', '2026-11-29', MON)).toMatchObject({
      from: '2026-11-23',
      to: '2026-11-29',
    });
    expect(periodOf('week', '2026-11-29', SUN)).toMatchObject({
      from: '2026-11-29',
      to: '2026-12-05',
    });
  });
  it('a month and a year cover their whole calendar span', () => {
    expect(periodOf('month', '2026-02-10', MON)).toMatchObject({
      from: '2026-02-01',
      to: '2026-02-28',
    });
    expect(periodOf('month', '2028-02-10', MON).to).toBe('2028-02-29');
    expect(periodOf('year', '2026-06-01', MON)).toMatchObject({
      from: '2026-01-01',
      to: '2026-12-31',
    });
  });
});

describe('shiftPeriod', () => {
  it('steps a month across a year boundary both ways', () => {
    const jan = periodOf('month', '2026-01-15', MON);
    expect(shiftPeriod(jan, -1, MON)).toMatchObject({ from: '2025-12-01', to: '2025-12-31' });
    expect(shiftPeriod(periodOf('month', '2026-12-01', MON), 1, MON).from).toBe('2027-01-01');
  });
  it('steps weeks, days and years', () => {
    const w = periodOf('week', '2026-11-29', MON);
    expect(previousPeriod(w, MON)).toMatchObject({ from: '2026-11-16', to: '2026-11-22' });
    expect(shiftPeriod(periodOf('day', '2026-03-01', MON), -1, MON).from).toBe('2026-02-28');
    expect(shiftPeriod(periodOf('year', '2026-03-01', MON), -1, MON).from).toBe('2025-01-01');
  });
});

describe('selection rules', () => {
  const today = '2026-11-29';
  it('future periods are not selectable, the current one is', () => {
    expect(isSelectable(periodOf('month', today, MON), today)).toBe(true);
    expect(isSelectable(shiftPeriod(periodOf('month', today, MON), 1, MON), today)).toBe(false);
    expect(isSelectable(shiftPeriod(periodOf('day', today, MON), 1, MON), today)).toBe(false);
    expect(isSelectable(periodOf('week', today, MON), today)).toBe(true);
  });
  it('knows whether it holds today', () => {
    expect(containsDay(periodOf('week', today, MON), today)).toBe(true);
    expect(containsDay(previousPeriod(periodOf('week', today, MON), MON), today)).toBe(false);
  });
  it('lists the months and days it spans', () => {
    expect(monthsOf({ kind: 'week', from: '2026-11-30', to: '2026-12-06' })).toEqual([
      '2026-11',
      '2026-12',
    ]);
    expect(monthsOf(periodOf('year', today, MON))).toHaveLength(12);
    expect(daysIn(periodOf('week', today, MON))).toBe(7);
    expect(daysIn(periodOf('year', '2028-01-01', MON))).toBe(366);
  });
});

describe('periodLabel', () => {
  const today = '2026-11-29';
  it('says Today for the current day', () => {
    expect(periodLabel(periodOf('day', today, MON), 'en-GB', today, 'Today')).toBe(
      'Today · Sun 29 Nov',
    );
    expect(periodLabel(periodOf('day', '2026-11-20', MON), 'en-GB', today, 'Today')).toBe(
      'Fri 20 Nov',
    );
  });
  it('collapses a week inside one month', () => {
    expect(periodLabel(periodOf('week', today, MON), 'en-GB', today, 'Today')).toBe('23 – 29 Nov');
    expect(
      periodLabel({ kind: 'week', from: '2026-11-30', to: '2026-12-06' }, 'en-GB', today, 'Today'),
    ).toBe('30 Nov – 6 Dec');
  });
  it('adds a year only when it is not this year', () => {
    expect(periodLabel(periodOf('day', '2025-03-04', MON), 'en-GB', today, 'Today')).toContain(
      '2025',
    );
    expect(periodLabel(periodOf('month', today, MON), 'en-GB', today, 'Today')).toBe(
      'November 2026',
    );
    expect(periodLabel(periodOf('year', today, MON), 'en-GB', today, 'Today')).toBe('2026');
  });
});
