import { describe, expect, it } from 'vitest';

import { inWindow, localDay, windowFor, withDayHeadings } from '../src/lib/activityFilter';
import { rankNeeds } from '../src/lib/needsYou';
import { sortRows, splitTotals, topNet } from '../src/lib/listSort';

const big = 9007199254740993n;
const row = (name: string, net: bigint, at?: string) => ({
  name,
  at,
  nets: [{ currency: 'INR', net }],
});

describe('sorting', () => {
  it('money-first puts the biggest unsettled first, settled last, beyond 2^53', () => {
    const out = sortRows([row('a', 0n), row('b', big), row('c', -(big + 1n))], 'money');
    expect(out.map((r) => r.name)).toEqual(['c', 'b', 'a']);
  });
  it('sorts by name and by recency', () => {
    expect(sortRows([row('b', 1n), row('a', 1n)], 'name')[0]!.name).toBe('a');
    expect(
      sortRows([row('a', 1n, '2026-01-01'), row('b', 1n, '2026-02-01')], 'recent')[0]!.name,
    ).toBe('b');
  });
  it('totals split owed and owe per currency', () => {
    const t = splitTotals([row('a', big), row('b', big), row('c', -5n)]);
    expect(t.owedToMe.get('INR')).toBe(big * 2n);
    expect(t.iOwe.get('INR')).toBe(5n);
    expect(topNet([{ currency: 'INR', net: 0n }])).toBeNull();
  });
});

describe('activity filters', () => {
  const now = new Date(2026, 11, 7, 12);
  it('windows', () => {
    expect(windowFor('today', now)).toEqual({ from: '2026-12-07', to: '2026-12-07' });
    expect(windowFor('month', now).from).toBe('2026-12-01');
    expect(windowFor('days7', now).from).toBe('2026-12-01');
    expect(windowFor('all', now)).toEqual({ from: null, to: null });
  });
  it('filters and groups by local day', () => {
    const w = windowFor('today', now);
    expect(inWindow(new Date(2026, 11, 7, 1).toISOString(), w)).toBe(true);
    expect(inWindow(new Date(2026, 11, 6, 23).toISOString(), w)).toBe(false);
    const rows = [
      { created_at: new Date(2026, 11, 7, 9).toISOString() },
      { created_at: new Date(2026, 11, 7, 8).toISOString() },
      { created_at: new Date(2026, 11, 6, 8).toISOString() },
    ];
    expect(withDayHeadings(rows).map((r) => r.first)).toEqual([true, false, true]);
    expect(localDay(rows[0]!.created_at)).toBe('2026-12-07');
  });
});

describe('needs you', () => {
  it('ranks by size, signs, and caps, beyond 2^53', () => {
    const p = (key: string, net: string) =>
      ({ person_key: key, display_name: key, currency: 'INR', net }) as never;
    const out = rankNeeds([p('a', '5'), p('b', '-9007199254740993'), p('c', '0'), p('d', '7')], 2);
    expect(out.map((n) => [n.key, n.collect])).toEqual([
      ['b', false],
      ['d', true],
    ]);
    expect(out[0]!.amount).toBe(9007199254740993n);
  });
});
