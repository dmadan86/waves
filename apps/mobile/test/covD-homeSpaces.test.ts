import { beforeEach, describe, expect, it, vi } from 'vitest';

import { render, resetHarness } from './support/hookHarness';

vi.mock('react', async () => {
  const h = await import('./support/hookHarness');
  return { ...h.fakeReact, default: h.fakeReact };
});

const s = vi.hoisted(() => ({
  groups: [] as Record<string, unknown>[],
  members: {} as Record<string, unknown[]>,
  rules: {} as Record<string, unknown[]>,
  expenses: {} as Record<string, unknown[]>,
}));

vi.mock('@waves/core', async (orig) => ({
  ...(await orig<typeof import('@waves/core')>()),
  materialiseGroups: () => s.groups,
  materialiseMembers: (_m: unknown, _q: unknown, o: { groupId: string }) =>
    s.members[o.groupId] ?? [],
  materialiseGroupRecurring: (_m: unknown, _q: unknown, o: { groupId: string }) =>
    s.rules[o.groupId] ?? [],
  groupRecurringFromRow: (r: unknown) => r,
  materialiseExpenses: (_m: unknown, _q: unknown, o: { groupId: string }) =>
    s.expenses[o.groupId] ?? [],
  fallbackCurrency: () => 'USD',
}));
vi.mock('@/data/personal', () => ({ todayIso: () => '2026-12-17' }));
vi.mock('@/data/hooks', () => ({ toSnapshot: (e: unknown) => e }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ profile: { id: 'p1' } }) }));
vi.mock('@/lib/householdBills', () => ({
  groupBillsForPayer: (rules: { id: string; payer: string }[], me: string) =>
    rules.filter((r) => r.payer === me).map((r) => ({ ruleId: r.id })),
}));
vi.mock('@/sync', () => ({ useSync: () => ({ mirror: {}, queue: [] }) }));

const { useHomeSpaceFigures } = await import('../src/data/homeSpaces');

const rule = (id: string, nextDate: string, extra: Record<string, unknown> = {}) => ({
  id,
  nextDate,
  status: 'active',
  description: `Bill ${id}`,
  amount: 100n,
  payer: 'm1',
  ...extra,
});
const spend = (
  date: string,
  amount: bigint,
  currency = 'INR',
  deletedAt: string | null = null,
) => ({
  date,
  amount,
  currency,
  deletedAt,
});

beforeEach(() => {
  resetHarness();
  s.groups = [];
  s.members = {};
  s.rules = {};
  s.expenses = {};
});

describe('useHomeSpaceFigures', () => {
  it('gives a pot its month left, spend and soonest active bill, and collects my bills', () => {
    s.groups = [
      {
        id: 'pot',
        type: 'trip',
        ledger_mode: 'pool',
        default_currency: 'INR',
        budget_minor: '5000',
      },
      { id: 'trip', type: 'trip' },
      { id: 'couple', type: 'couple', default_currency: 'INR' },
    ];
    s.members = {
      pot: [{ id: 'm1', profile_id: 'p1', left_at: null }],
      couple: [{ id: 'm1', profile_id: 'p1', left_at: null }],
    };
    s.rules = {
      pot: [
        rule('late', '2026-12-30'),
        rule('soon', '2026-12-20'),
        rule('same', '2026-12-20'),
        rule('paused', '2026-12-18', { status: 'paused' }),
      ],
      couple: [rule('rent', '2026-12-25'), rule('theirs', '2026-12-25', { payer: 'm2' })],
    };
    s.expenses = {
      pot: [
        spend('2026-12-03', 1200n),
        spend('2026-12-05', 300n, 'USD'),
        spend('2026-11-30', 999n),
        spend('2026-12-09', 500n, 'INR', '2026-12-10'),
        null,
      ],
    };
    const { pool, myBills } = render(() => useHomeSpaceFigures());
    expect([...pool.keys()]).toEqual(['pot']);
    expect(pool.get('pot')).toEqual({
      currency: 'INR',
      spent: 1200n,
      left: 3800n,
      nextBill: { description: 'Bill soon', amount: 100n, date: '2026-12-20' },
    });
    expect(myBills.map((b) => b.ruleId)).toEqual(['late', 'soon', 'same', 'paused', 'rent']);
  });

  it('has no budget left figure without a valid budget, clamps an overspend to zero', () => {
    s.groups = [
      { id: 'a', ledger_mode: 'pool', budget_minor: null },
      { id: 'b', ledger_mode: 'pool', budget_minor: 'abc', default_currency: 'INR' },
      { id: 'c', ledger_mode: 'pool', budget_minor: '100', default_currency: 'INR' },
    ];
    s.expenses = { c: [spend('2026-12-01', 400n)] };
    const { pool, myBills } = render(() => useHomeSpaceFigures());
    expect(pool.get('a')).toEqual({ currency: 'USD', spent: 0n, left: null, nextBill: null });
    expect(pool.get('b')!.left).toBeNull();
    expect(pool.get('c')!.left).toBe(0n);
    expect(myBills).toEqual([]);
  });
});
