import { describe, expect, it } from 'vitest';

import { b513 } from '../src/lib/company/b513Strings';
import { dueTile, tileSpanText } from '../src/lib/company/tickets';

const now = Date.parse('2026-12-07T10:00:00Z');
const hour = 3_600_000;

describe('ticket due tile', () => {
  it('is overdue when past, due when ahead, absent once finished', () => {
    const at = (ms: number) => new Date(now + ms).toISOString();
    expect(dueTile({ status: 'open', dueAt: at(-2 * hour) }, now)?.kind).toBe('overdue');
    expect(dueTile({ status: 'open', dueAt: at(3 * hour) }, now)?.kind).toBe('due');
    expect(dueTile({ status: 'resolved', dueAt: at(-hour) }, now)).toBeNull();
    expect(dueTile({ status: 'open', dueAt: null }, now)).toBeNull();
  });

  it('spells days with the plural and keeps short units for hours', () => {
    const days = (n: number) => `${n} d`;
    expect(tileSpanText(17 * 24 * hour, days, () => 'short')).toBe('17 d');
    expect(tileSpanText(3 * hour, days, () => 'short')).toBe('short');
  });
});

describe('5.13 strings', () => {
  it('has the same keys in all four languages', () => {
    const keys = Object.keys(b513.en).sort();
    for (const l of ['ta', 'hi', 'ar'] as const) expect(Object.keys(b513[l]).sort()).toEqual(keys);
  });
});
