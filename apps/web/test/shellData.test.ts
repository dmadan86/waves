import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/waves', () => ({ waves: {}, supabase: {} }));

import { buildPaletteData, expenseIds } from '../src/lib/paletteData';
import { memberNets, spentTotals } from '../src/lib/groupFigures';
import { isBlocked } from '../src/lib/shortcuts';

const bill = (id: string, currency: string, amount: string, fx: unknown = null) =>
  ({
    id,
    deleted_at: null,
    currentVersion: {
      currency,
      amount,
      payers: [{ member_id: 'm1', amount }],
      shares: [{ member_id: 'm1', amount }],
      expense_date: '2026-12-01',
      fx,
    },
  }) as never;

describe('spentTotals', () => {
  const eur = bill('e1', 'EUR', '1000', { from: 'EUR', to: 'USD', num: '11', den: '10' });
  const noRate = bill('e2', 'GBP', '500');
  const usd = bill('e3', 'USD', '2000');

  it('sums rated foreign bills into the group currency and keeps unrated ones apart', () => {
    expect(spentTotals([usd, eur, noRate], 'USD', true)).toEqual([
      { currency: 'USD', amount: 3100n },
      { currency: 'GBP', amount: 500n },
    ]);
  });

  it('keeps every currency separate when the group does not convert', () => {
    const totals = spentTotals([usd, eur], 'USD', false);
    expect(totals).toEqual([
      { currency: 'USD', amount: 2000n },
      { currency: 'EUR', amount: 1000n },
    ]);
  });
});

describe('memberNets', () => {
  it('reports a balance owed in another currency, group currency first', () => {
    const net = new Map([
      ['USD', new Map([['m1', 0n]])],
      ['EUR', new Map([['m1', -300n]])],
    ]) as never;
    expect(memberNets(net, 'm1', 'USD')).toEqual([{ currency: 'EUR', amount: -300n }]);
    expect(memberNets(net, 'm2', 'USD')).toEqual([]);
  });
});

describe('buildPaletteData', () => {
  const group = { id: 'g1', name: 'Trip', cover_emoji: null } as never;
  const members = [
    { id: 'm1', group_id: 'g1', profile_id: 'me', ghost_name: null, left_at: null },
    { id: 'm2', group_id: 'g1', profile_id: 'p2', ghost_name: null, left_at: null },
    { id: 'm3', group_id: 'g1', profile_id: null, ghost_name: 'Ghost', left_at: null },
  ] as never[];
  const activity = [
    { id: 'a1', group_id: 'g1', verb: 'added', object_type: 'expense', object_id: 'x1' },
    { id: 'a2', group_id: 'g1', verb: 'added', object_type: 'settlement', object_id: 's1' },
  ] as never[];

  it('names registered members from their profile and links their member id', () => {
    const data = buildPaletteData({
      profileId: 'me',
      groups: [group],
      byGroup: new Map([['g1', members]]),
      profileNames: new Map([['p2', 'Priya']]),
      activity,
      expenseNames: new Map([['x1', 'Taxi']]),
    });
    expect(data.people).toEqual([
      { key: 'p2', name: 'Priya', groupId: 'g1', memberId: 'm2' },
      { key: 'm3', name: 'Ghost', groupId: 'g1', memberId: 'm3' },
    ]);
    expect(data.expenses).toEqual([{ id: 'x1', name: 'Taxi', groupId: 'g1', groupName: 'Trip' }]);
  });

  it('asks for every expense in recent activity, not only commented ones', () => {
    expect(expenseIds(activity)).toEqual(['x1']);
  });
});

describe('isBlocked', () => {
  it('blocks while a dialog is open or a field has focus', () => {
    expect(isBlocked(null, true)).toBe(true);
    expect(isBlocked(null, false)).toBe(false);
    expect(isBlocked({ tagName: 'INPUT' } as never, false)).toBe(true);
    expect(isBlocked({ tagName: 'DIV' } as never, false)).toBe(false);
  });
});
