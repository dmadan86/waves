/**
 * A child just added has a name and little else: no birth date, school or grade, no fees, and a
 * currency that may be empty (an older record, or a space whose currency was blank). The Kids
 * list, its rows and the report must all draw for that child; a figure formatted in an empty
 * currency throws a RangeError and takes the screen down.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { decodeChild, encodeChild, formatParts, money, type PersonalChild } from '@waves/core';

import { kidCurrency, kidRowFigures, kidsReportFigures } from '@/lib/kidsPlan';

const TODAY = '2026-12-11';

/** What `createChild` writes for a name-only child, read back the way `useKids` reads it. */
function created(currency: string): PersonalChild {
  const draft = {
    name: 'Aarav',
    birthDate: null,
    birthYear: null,
    school: null,
    grade: null,
    yearStartMonth: 4,
    currency,
  };
  const wire = encodeChild({ ...draft, notes: null, customFields: [], items: [] });
  return decodeChild('child-1', JSON.parse(JSON.stringify(wire)) as Record<string, unknown>);
}

/** Formats the way `useWealthMoney` does: `money()` refuses a code that is not ISO-4217. */
const fmt = (amount: bigint, currency: string): string =>
  formatParts(money(amount, currency), { locale: 'en-IN' }).text;

describe('a freshly created child', () => {
  it('reads back with every field the Kids screens use', () => {
    const c = created('INR');
    expect(c.items).toEqual([]);
    expect(c.customFields).toEqual([]);
    expect(c.notes).toBeNull();
    expect(c.school).toBeNull();
    expect(c.grade).toBeNull();
    expect(c.birthDate).toBeNull();
    expect(c.currency).toBe('INR');
  });

  it('reads an empty currency back as empty, which no formatter accepts', () => {
    expect(created('').currency).toBe('');
    expect(() => fmt(0n, '')).toThrow();
  });
});

describe('kidCurrency', () => {
  it("keeps the child's own currency", () => {
    expect(kidCurrency('AED', 'INR')).toBe('AED');
  });
  it("falls back to the space's when the child's is empty or not a code", () => {
    expect(kidCurrency('', 'INR')).toBe('INR');
    expect(kidCurrency(null, 'INR')).toBe('INR');
    expect(kidCurrency('rupees', 'INR')).toBe('INR');
  });
  it('never returns something a formatter refuses', () => {
    expect(() => fmt(0n, kidCurrency('', ''))).not.toThrow();
    expect(() => fmt(0n, kidCurrency(undefined, undefined))).not.toThrow();
  });
});

describe('the Kids list with one minimal child', () => {
  for (const [own, space] of [
    ['INR', 'INR'],
    ['', 'INR'],
    ['', ''],
  ] as const) {
    it(`draws its row and report (child "${own}", space "${space}")`, () => {
      const c = created(own);
      const row = kidRowFigures(c, [], TODAY, space);
      expect(row.next).toBeNull();
      expect(row.spent).toBe(0n);
      expect(() => fmt(row.spent, row.currency)).not.toThrow();
      expect(row.initial).toBe('A');

      const report = kidsReportFigures([c], [], kidCurrency(space, space), TODAY, 'Other');
      expect(report.year.total).toBe(0n);
      expect(report.byItem).toEqual([]);
      expect(report.upcoming).toEqual([]);
      expect(report.others).toEqual([]);
      expect(() => fmt(report.year.total, report.currency)).not.toThrow();
      expect(() => fmt(report.term?.total ?? 0n, report.currency)).not.toThrow();
    });
  }

  it('counts a child with no currency of its own in the report currency', () => {
    const c = created('');
    const withTerm: PersonalChild = {
      ...c,
      items: [
        {
          id: 'i1',
          name: 'School fee',
          preset: 'school_fee',
          remindDaysBefore: 7,
          plan: null,
          terms: [
            {
              id: 't1',
              name: 'Term 1',
              dueDate: '2027-01-10',
              amount: 500000n,
              paidOn: null,
              txnId: null,
            },
          ],
        },
      ],
    };
    const report = kidsReportFigures([withTerm], [], 'INR', TODAY, 'Other');
    expect(report.upcoming.map((m) => m.total)).toEqual([500000n]);
    const row = kidRowFigures(withTerm, [], TODAY, 'INR');
    expect(row.currency).toBe('INR');
    expect(row.next?.currency).toBe('INR');
    expect(row.next?.inDays).toBe(30);
  });

  it('starts a name that is blank or opens with a symbol on a readable initial', () => {
    expect(kidRowFigures({ ...created('INR'), name: '' }, [], TODAY, 'INR').initial).toBe('?');
    expect(
      kidRowFigures({ ...created('INR'), name: '  zoë' }, [], TODAY, 'INR', 'en').initial,
    ).toBe('Z');
  });
});

describe('the space currency', () => {
  it('treats a blank household currency as unset', () => {
    const src = readFileSync(join(__dirname, '../src/data/personalWealth.ts'), 'utf8');
    const body = src.slice(src.indexOf('export function useSpaceCurrency'));
    expect(body.slice(0, body.indexOf('\n}'))).toMatch(/\|\| mine/);
  });
});
