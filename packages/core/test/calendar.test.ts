import { describe, expect, it } from 'vitest';

import { weekStartForRegion, weekStartFromTable } from '../src/money/region';
import { nextOccurrence } from '../src/personal/dates';
import {
  clampedDate,
  daysInMonth,
  nextAnnualDate,
  nextDateOnDay,
  startOfWeek,
  weekdayOf,
} from '../src/time';

describe('month days', () => {
  it('knows the length of every kind of month', () => {
    expect([1, 2, 4, 12].map((m) => daysInMonth(2026, m))).toEqual([31, 28, 30, 31]);
    expect([2028, 2000, 2100].map((y) => daysInMonth(y, 2))).toEqual([29, 29, 28]);
  });

  it('clamps a day past the end of a short month', () => {
    expect(clampedDate(2026, 2, 31)).toBe('2026-02-28');
    expect(clampedDate(2028, 2, 30)).toBe('2028-02-29');
    expect(clampedDate(2026, 4, 31)).toBe('2026-04-30');
    expect(clampedDate(2026, 3, 5)).toBe('2026-03-05');
  });

  it('finds the next date on the 29th, 30th or 31st without skipping a short month', () => {
    expect(nextDateOnDay('2026-01-31', 31)).toBe('2026-01-31');
    expect(nextDateOnDay('2026-02-01', 31)).toBe('2026-02-28');
    expect(nextDateOnDay('2026-01-30', 29)).toBe('2026-02-28');
    expect(nextDateOnDay('2028-01-31', 30)).toBe('2028-02-29');
    expect(nextDateOnDay('2026-12-31', 30)).toBe('2027-01-30');
  });

  it('brings an annual day round, 29 Feb on 28 Feb in other years', () => {
    expect(nextAnnualDate('2026-10-19', 10, 19)).toBe('2026-10-19');
    expect(nextAnnualDate('2026-10-20', 10, 19)).toBe('2027-10-19');
    expect(nextAnnualDate('2027-03-01', 2, 29)).toBe('2028-02-29');
    expect(nextAnnualDate('2026-03-01', 2, 29)).toBe('2027-02-28');
  });

  // It used to answer "2026-04-31", a date that does not exist and so was always 0 days away.
  it('gives a saved date of 31 April a real day', () => {
    expect(nextOccurrence(31, 4, '2026-04-10')).toEqual({ date: '2026-04-30', inDays: 20 });
  });
});

describe('startOfWeek', () => {
  it('steps back to the asked weekday, Monday by default, across a year end', () => {
    // 2026-11-28 is a Saturday.
    expect(weekdayOf('2026-11-28')).toBe(6);
    expect(startOfWeek('2026-11-28')).toBe('2026-11-23');
    expect(startOfWeek('2026-11-28', 0)).toBe('2026-11-22');
    expect(startOfWeek('2026-11-28', 5)).toBe('2026-11-27');
    expect(startOfWeek('2026-11-28', 6)).toBe('2026-11-28');
    expect(startOfWeek('2026-11-23')).toBe('2026-11-23');
    expect(startOfWeek('2027-01-01')).toBe('2026-12-28');
  });
});

describe('week start by region', () => {
  it('has a table that agrees with the engine for every current region', () => {
    const names = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' });
    // Codes withdrawn from ISO 3166 (Burma, Rhodesia, South Yemen); no phone reports one.
    const withdrawn = new Set(['BU', 'RH', 'YD']);
    const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
    const regions = letters
      .flatMap((a) => letters.map((b) => a + b))
      .filter((code) => names.of(code) && !withdrawn.has(code));
    expect(regions.length).toBeGreaterThan(200);
    const differ = regions.filter((code) => weekStartFromTable(code) !== weekStartForRegion(code));
    expect(differ).toEqual([]);
  });

  it('is right without the engine, as on the phone: Saudi Arabia on Sunday, not Saturday', () => {
    const engine = Intl as unknown as { Locale: unknown };
    const real = engine.Locale;
    engine.Locale = undefined;
    try {
      expect(['SA', 'AE', 'EG', 'PK', 'MV', 'GB', null].map(weekStartForRegion)).toEqual([
        0, 1, 6, 0, 5, 1, 1,
      ]);
    } finally {
      engine.Locale = real;
    }
  });
});
