import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MutationKind, recurringOccurrenceId } from '@waves/core';

import { render, resetHarness, type CapturedMutation } from './support/hookHarness';

vi.mock('react', async () => {
  const h = await import('./support/hookHarness');
  return { ...h.fakeReact, default: h.fakeReact };
});
vi.mock(
  '@tanstack/react-query',
  async () => (await import('./support/hookHarness')).fakeReactQuery,
);

const s = vi.hoisted(() => ({
  mutate: vi.fn(async (..._a: unknown[]) => undefined),
  hydrated: true,
  members: [] as unknown[],
  income: [] as Record<string, unknown>[],
  group: null as Record<string, unknown> | null,
  rows: [] as Record<string, unknown>[],
  budget: null as { amountMinor: bigint } | null,
  upsert: vi.fn(async (..._a: unknown[]) => undefined),
  confirm: vi.fn(async () => true),
  viewer: 'p1' as string | null,
  removeDemo: vi.fn(async () => undefined),
  saveDemo: vi.fn(),
}));

vi.mock('@waves/core', async (orig) => ({
  ...(await orig<typeof import('@waves/core')>()),
  materialiseMembers: () => s.members,
  materialiseGroupIncome: (_m: unknown, _q: unknown, o: { myMemberId: string | null }) =>
    s.income.map((r) => ({ ...r, mine: o.myMemberId })),
  fallbackCurrency: () => 'EUR',
}));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'plan-new' }));
vi.mock('@/lib/auth', () => ({
  useAuth: () => ({ profile: { id: 'p1' } }),
  useViewerId: () => s.viewer,
}));
vi.mock('@/sync', () => ({
  useSync: () => ({ mirror: {}, queue: [], hydrated: s.hydrated, mutate: s.mutate }),
}));
vi.mock('@/data/hooks', () => ({
  toSnapshot: (row: { currentVersion: { amount: string } }) =>
    /^\d+$/.test(row.currentVersion.amount) ? row : null,
  useGroup: () => ({ group: { data: s.group }, expenses: { rows: s.rows } }),
  useGroupBudget: () => ({ data: s.budget }),
}));
vi.mock('@/data/personal', () => ({
  useUpsertPersonalRecord: () => ({ mutateAsync: s.upsert, isPending: false }),
}));
vi.mock('@/data/personalWealth', () => ({ usePersonalWealth: () => ({ tenancies: [] }) }));
vi.mock('@/lib/recurringLinks', () => ({
  recurringTxnLinks: (rule: { tenancyId?: string | null }) =>
    rule.tenancyId ? { tenancyId: rule.tenancyId } : {},
}));
vi.mock('@/lib/dialog', () => ({ useDialog: () => ({ confirm: s.confirm }) }));
vi.mock('@/i18n', () => ({
  useStrings: () => ({
    t: {
      demo: {
        removeConfirmTitle: 'Remove?',
        removeConfirmBody: 'Sure',
        removeConfirmCta: 'Remove',
      },
    },
  }),
}));
vi.mock('../src/demo/store', () => ({ removeDemo: s.removeDemo }));
vi.mock('../src/demo/useDemoActive', () => ({ saveDemoStateToAccount: s.saveDemo }));

const income = await import('../src/data/groupIncome');
const { useHouseholdLedger } = await import('../src/data/householdLedger');
const { usePostRecurring } = await import('../src/data/postRecurring');
const { useRemoveDemo } = await import('../src/demo/useRemoveDemo');
const gate = await import('../src/demo/gateStore');

beforeEach(() => {
  resetHarness();
  s.mutate.mockClear();
  s.upsert.mockClear();
  s.confirm.mockReset();
  s.confirm.mockResolvedValue(true);
  s.removeDemo.mockClear();
  s.saveDemo.mockClear();
  s.viewer = 'p1';
  s.hydrated = true;
});

describe('group income', () => {
  it('keeps well-formed plans as bigint, skips malformed amounts, marks pending', () => {
    s.members = [
      { id: 'm0', profile_id: 'p1', left_at: '2026-01-01' },
      { id: 'm1', profile_id: 'p1', left_at: null },
    ];
    s.income = [
      {
        id: 'i1',
        member_id: 'm1',
        label: 'Salary',
        kind: 'salary',
        amount_minor: '500000',
        currency: 'INR',
        day_of_month: 1,
        active: true,
        pending: true,
      },
      { id: 'i2', amount_minor: '12.5' },
      { id: 'i3', amount_minor: -300, member_id: 'm2', pending: undefined },
    ];
    const { plans, isLoading } = render(() => income.useGroupIncome('g'));
    expect(isLoading).toBe(false);
    expect(plans.map((p) => p.id)).toEqual(['i1', 'i3']);
    expect(plans[0]).toEqual({
      id: 'i1',
      memberId: 'm1',
      label: 'Salary',
      kind: 'salary',
      amount: 500000n,
      currency: 'INR',
      dayOfMonth: 1,
      active: true,
      pending: true,
    });
    expect(plans[1]!.amount).toBe(-300n);
    expect(plans[1]!.pending).toBe(false);
    s.hydrated = false;
    expect(render(() => income.useGroupIncome('g')).isLoading).toBe(true);
  });
  it('sets a new or existing plan and deletes one', async () => {
    const set = render(() => income.useSetIncome('g')) as unknown as CapturedMutation<
      Record<string, unknown>,
      string
    >;
    const input = {
      memberId: 'm1',
      label: '  Rent in ',
      kind: 'rent',
      amount: 1200n,
      currency: 'INR',
      dayOfMonth: 5,
    };
    await expect(set.mutationFn(input)).resolves.toBe('plan-new');
    expect(s.mutate).toHaveBeenLastCalledWith(MutationKind.GroupIncomeSet, 'g', {
      planId: 'plan-new',
      memberId: 'm1',
      label: 'Rent in',
      kind: 'rent',
      amountMinor: '1200',
      currency: 'INR',
      dayOfMonth: 5,
      active: true,
    });
    await expect(set.mutationFn({ ...input, planId: 'p7', active: false })).resolves.toBe('p7');
    expect((s.mutate.mock.calls[1]![2] as { active: boolean }).active).toBe(false);
    const del = render(() => income.useDeleteIncome('g')) as unknown as CapturedMutation;
    await del.mutationFn('p7');
    expect(s.mutate).toHaveBeenLastCalledWith(MutationKind.GroupIncomeDelete, 'g', {
      planId: 'p7',
    });
  });
});

describe('useHouseholdLedger', () => {
  const row = (id: string, extra: Record<string, unknown> = {}, amount = '250') => ({
    id,
    deleted_at: null,
    currentVersion: {
      amount,
      currency: 'INR',
      category: 'food',
      description: `note ${id}`,
      expense_date: '2026-12-02',
    },
    ...extra,
  });
  it('maps live well-formed expenses and a positive budget', () => {
    s.group = { default_currency: 'INR' };
    s.rows = [
      row('a'),
      row('b', { deleted_at: '2026-12-03' }),
      row('c', { currentVersion: null }),
      row('d', {}, 'x1'),
    ];
    s.budget = { amountMinor: 9000n };
    const out = render(() => useHouseholdLedger('g'));
    expect(out.currency).toBe('INR');
    expect(out.txns).toEqual([
      {
        id: 'a',
        kind: 'expense',
        amount: 250n,
        currency: 'INR',
        category: 'food',
        note: 'note a',
        date: '2026-12-02',
        loanId: null,
        recurringId: null,
      },
    ]);
    expect(out.budgets).toEqual([
      { id: 'household', category: null, limit: 9000n, currency: 'INR' },
    ]);
  });
  it('falls back currency and drops a zero or missing budget', () => {
    s.group = null;
    s.rows = [];
    s.budget = { amountMinor: 0n };
    expect(render(() => useHouseholdLedger(undefined))).toEqual({
      txns: [],
      budgets: [],
      currency: 'EUR',
    });
    s.budget = null;
    expect(render(() => useHouseholdLedger('g')).budgets).toEqual([]);
  });
});

describe('usePostRecurring', () => {
  const rule = {
    id: 'rule-1',
    txnKind: 'expense',
    amount: 500n,
    currency: 'INR',
    category: 'bills',
    note: 'Power',
    cadence: 'monthly',
    interval: 1,
    secondDay: null,
    anchorDate: '2026-11-10',
    nextDate: '2026-12-10',
    endDate: null,
    autoPost: false,
    active: true,
    tenancyId: 't1',
  } as never;
  it('posts the occurrence then steps the rule to its next date', async () => {
    const { post, isPending } = render(() => usePostRecurring());
    expect(isPending).toBe(false);
    await post(rule);
    expect(s.upsert).toHaveBeenCalledTimes(2);
    const first = s.upsert.mock.calls[0]![0] as { recordId: string; recordKind: string };
    expect(first.recordId).toBe(recurringOccurrenceId('rule-1', '2026-12-10'));
    expect(first.recordKind).toBe('txn');
    const second = s.upsert.mock.calls[1]![0] as {
      recordId: string;
      recordKind: string;
      data: unknown;
    };
    expect(second.recordId).toBe('rule-1');
    expect(second.recordKind).toBe('recurring');
    expect(JSON.stringify(second.data)).toContain('2027-01-10');
  });
  it('a late bill before the next date leaves the rule alone', async () => {
    const { post } = render(() => usePostRecurring());
    await post(rule, '2026-11-10');
    expect(s.upsert).toHaveBeenCalledTimes(1);
  });
});

describe('useRemoveDemo', () => {
  it('confirms, navigates and removes for the signed-in viewer', async () => {
    const onConfirmed = vi.fn();
    const run = render(() => useRemoveDemo(onConfirmed));
    await expect(run()).resolves.toBe(true);
    expect(s.confirm).toHaveBeenCalledWith({
      title: 'Remove?',
      body: 'Sure',
      confirmLabel: 'Remove',
      tone: 'danger',
    });
    expect(onConfirmed).toHaveBeenCalled();
    expect(s.saveDemo).toHaveBeenCalledWith('removed');
    expect(s.removeDemo).toHaveBeenCalledWith('p1');
  });
  it('does nothing on cancel or with nobody signed in', async () => {
    s.confirm.mockResolvedValue(false);
    await expect(render(() => useRemoveDemo())()).resolves.toBe(false);
    expect(s.removeDemo).not.toHaveBeenCalled();
    s.viewer = null;
    await expect(render(() => useRemoveDemo())()).resolves.toBe(false);
    expect(s.confirm).toHaveBeenCalledTimes(1);
  });
});

describe('demo gate signal', () => {
  it('reaches every listener until unsubscribed or reset', () => {
    const a = vi.fn();
    const b = vi.fn();
    gate.requestDemoGate();
    const offA = gate.subscribeDemoGate(a);
    gate.subscribeDemoGate(b);
    gate.requestDemoGate();
    offA();
    gate.requestDemoGate();
    gate.__resetDemoGateForTest();
    gate.requestDemoGate();
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(2);
  });
});
