import { describe, expect, it } from 'vitest';
import type { MoneyDate } from '@waves/core';

import { localDay, type CompanyActivityEvent } from '../src/lib/company/activity';
import { filterActivity } from '../src/lib/company/activityFilter';
import { b58 } from '../src/lib/company/b58Strings';
import { filterUpcoming, overdueTotals, upcomingCounts } from '../src/lib/company/upcomingList';

const date = (id: string, title: string, overdue: boolean, amountMinor: bigint | null): MoneyDate =>
  ({ id, title, overdue, amountMinor, day: '2026-12-01', kind: 'vendor_bill' }) as MoneyDate;

describe('upcoming money dates', () => {
  const items = [
    date('a:1', 'Sharma Steel', true, 12_345_678_901_234_567n),
    date('a:2', 'Ravi Paints', false, 500n),
    date('a:3', 'Late Co', true, 1n),
  ];
  it('counts and filters', () => {
    expect(upcomingCounts(items)).toEqual({ all: 3, overdue: 2, upcoming: 1 });
    expect(filterUpcoming(items, 'overdue', '').map((i) => i.id)).toEqual(['a:1', 'a:3']);
    expect(filterUpcoming(items, 'all', ' paints ').map((i) => i.id)).toEqual(['a:2']);
  });
  it('sums overdue exactly past the safe integer range', () => {
    expect(overdueTotals(items)).toEqual([[items[0]!.currency, 12_345_678_901_234_568n]]);
    expect(overdueTotals([items[0]!, { ...items[2]!, currency: 'USD' }]).length).toBe(2);
  });
});

describe('activity filter', () => {
  const at = (iso: string) => new Date(`${iso}T12:00:00`).getTime();
  const ev = (id: string, day: string, text: string) =>
    ({ id, at: at(day), text, vars: {} }) as unknown as CompanyActivityEvent;
  const events = [ev('1', '2026-12-01', 'Ravi paid'), ev('2', '2026-12-05', 'Esha marked')];
  const textOf = (e: CompanyActivityEvent) => e.text;
  it('filters by text and date range', () => {
    expect(localDay(events[0]!.at)).toBe('2026-12-01');
    expect(filterActivity(events, { query: 'esha', from: '', to: '' }, textOf)).toHaveLength(1);
    expect(filterActivity(events, { query: '', from: '2026-12-02', to: '' }, textOf)).toHaveLength(
      1,
    );
    expect(filterActivity(events, { query: '', from: '', to: '2026-12-01' }, textOf)[0]?.id).toBe(
      '1',
    );
  });
});

describe('b58 strings', () => {
  it('has every key in all four languages', () => {
    const keys = Object.keys(b58.en).sort();
    for (const lang of ['ta', 'hi', 'ar'] as const) {
      expect(Object.keys(b58[lang]).sort()).toEqual(keys);
      for (const k of keys) expect((b58[lang] as Record<string, string>)[k]).toBeTruthy();
    }
  });
});
