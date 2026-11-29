import { describe, expect, it } from 'vitest';

import {
  canReassign,
  dueTile,
  tileSpanText,
  viewerActions,
} from '../src/components/company/tickets/detailLogic';

const DAY = 86_400_000;
const now = Date.parse('2026-11-29T10:00:00Z');
const tk = (status: 'open' | 'resolved', dueAt: string) => ({ status, dueAt }) as never;

describe('ticket detail logic', () => {
  it('overdue tile when past due, due tile when not, none once finished', () => {
    expect(dueTile(tk('open', new Date(now - 17 * DAY).toISOString()), now)).toEqual({
      kind: 'overdue',
      ms: -17 * DAY,
    });
    expect(dueTile(tk('open', new Date(now + 3 * DAY).toISOString()), now)?.kind).toBe('due');
    expect(dueTile(tk('resolved', new Date(now - DAY).toISOString()), now)).toBeNull();
    expect(dueTile(tk('open', ''), now)).toBeNull();
  });
  it('actions: start+resolve on open, nothing for a viewer who cannot write', () => {
    expect(viewerActions('open', true)).toEqual(['start', 'resolve']);
    expect(viewerActions('resolved', true)).toEqual(['reopen', 'close']);
    expect(viewerActions('open', false)).toEqual([]);
  });
  it('reassign needs write, open and someone else', () => {
    const a = { id: 'a' };
    const b = { id: 'b' };
    expect(canReassign(true, true, [a, b], 'a')).toBe(true);
    expect(canReassign(true, true, [a], 'a')).toBe(false);
    // The assignee has left: the lone owner is still someone to give it to.
    expect(canReassign(true, true, [b], 'gone')).toBe(true);
    expect(canReassign(true, false, [a, b], 'a')).toBe(false);
    expect(canReassign(false, true, [a, b], 'a')).toBe(false);
  });
  it('tile text: plural days per language, short unit under two days', () => {
    const en = { one: '{n} day', other: '{n} days' };
    const ar = {
      zero: '{n} يوم',
      one: 'يوم واحد',
      two: 'يومان',
      few: '{n} أيام',
      many: '{n} يومًا',
      other: '{n} يوم',
    };
    const short = () => 'short';
    expect(tileSpanText(17 * DAY, 'en', en, short)).toBe('17 days');
    expect(tileSpanText(-3 * DAY, 'en', en, short)).toBe('3 days');
    expect(tileSpanText(5 * 3600_000, 'en', en, short)).toBe('short');
    expect(tileSpanText(3 * DAY, 'ar', ar, short)).toContain('أيام');
    expect(tileSpanText(2 * DAY, 'ar', ar, short)).toBe('يومان');
  });
});
