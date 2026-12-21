import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MutationKind } from '@waves/core';

import { render, resetHarness, unmount, type CapturedMutation } from './support/hookHarness';

vi.mock('react', async () => {
  const h = await import('./support/hookHarness');
  return { ...h.fakeReact, default: h.fakeReact };
});
vi.mock(
  '@tanstack/react-query',
  async () => (await import('./support/hookHarness')).fakeReactQuery,
);

const s = vi.hoisted(() => ({
  mirror: {} as unknown,
  queue: [] as unknown[],
  hydrated: true,
  mutate: vi.fn(async (..._a: unknown[]) => undefined),
  flush: vi.fn(async (..._a: unknown[]) => undefined),
  engineHydrated: true,
  members: {} as Record<string, unknown[]>,
  rules: {} as Record<string, unknown[]>,
  groups: [] as Record<string, unknown>[],
  group: null as Record<string, unknown> | null,
  rpc: vi.fn(),
  report: vi.fn(),
  reminders: vi.fn(async (..._a: unknown[]) => undefined),
  appListener: null as null | ((next: string) => void),
  remove: vi.fn(),
  replan: vi.fn(),
  auth: { session: { user: { id: 'u1' } }, profile: { id: 'p1' } } as Record<string, unknown>,
}));

vi.mock('@waves/core', async (orig) => ({
  ...(await orig<typeof import('@waves/core')>()),
  materialiseMembers: (_m: unknown, _q: unknown, o: { groupId: string }) =>
    s.members[o.groupId] ?? [],
  materialiseGroupRecurring: (_m: unknown, _q: unknown, o: { groupId: string }) =>
    s.rules[o.groupId] ?? [],
  groupRecurringFromRow: (row: unknown) => row,
  materialiseGroup: () => s.group,
  materialiseGroups: () => s.groups,
}));
vi.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { MD5: 'MD5' },
  digestStringAsync: vi.fn(async (_a: string, seed: string) => `hex(${seed})`),
}));
vi.mock('react-native', () => ({
  AppState: {
    addEventListener: (_e: string, fn: (next: string) => void) => {
      s.appListener = fn;
      return { remove: s.remove };
    },
  },
}));
vi.mock('@/data/personal', () => ({ todayIso: () => '2026-12-17' }));
vi.mock('@/lib/auth', () => ({ useAuth: () => s.auth }));
vi.mock('@/lib/backend', () => ({ authedRpc: s.rpc }));
vi.mock('@/i18n', () => ({
  fill: (v: string, vars: Record<string, string>) =>
    v.replace(/\{(\w+)\}/g, (_x, k: string) => vars[k] ?? ''),
  useStrings: () => ({
    locale: 'en',
    t: {
      household: {
        reminderToday: 'Today: {bill}',
        reminderAhead: 'Soon: {bill}',
        reminderBody: '{amount} in {group}',
      },
    },
  }),
}));
vi.mock('@/data/serialiseExpense', () => ({
  serialiseExpense: (v: Record<string, unknown>) => ({ serialised: true, ...v }),
}));
vi.mock('@/lib/householdBills', () => ({
  groupBillsForPayer: (rules: { id: string; payer?: string }[], me: string) =>
    rules
      .filter((r) => r.payer === me)
      .map((r) => ({
        ruleId: r.id,
        date: '2026-12-20',
        amount: 1500n,
        currency: 'INR',
        description: `Bill ${r.id}`,
        groupId: (r as { groupId?: string }).groupId ?? 'g1',
      })),
  createReplanner: (run: () => Promise<void>) => {
    const request = () => {
      s.replan();
      void run();
    };
    return request;
  },
  hexToUuid: (hex: string) => `uuid:${hex}`,
  occurrenceSeed: (kind: string, rule: string, date: string) => `${kind}|${rule}|${date}`,
}));
vi.mock('@/lib/householdBillReminders', () => ({ syncBillReminders: s.reminders }));
vi.mock('@/lib/observability', () => ({ reportHandled: s.report }));
vi.mock('@/sync', () => ({
  useSync: () => ({
    mirror: s.mirror,
    queue: s.queue,
    hydrated: s.hydrated,
    mutate: s.mutate,
    flush: s.flush,
  }),
  syncEngine: {
    getState: () => ({ mirror: s.mirror, queue: s.queue, hydrated: s.engineHydrated }),
  },
}));

const mod = await import('../src/data/groupRecurring');

const me = { id: 'm1', profile_id: 'p1', left_at: null };
const other = { id: 'm2', profile_id: 'p2', left_at: null };

beforeEach(() => {
  resetHarness();
  s.hydrated = true;
  s.engineHydrated = true;
  s.members = { g1: [me, other] };
  s.rules = { g1: [{ id: 'r1', payer: 'm1', groupId: 'g1' }] };
  s.groups = [{ id: 'g1', type: 'couple', name: 'Home' }];
  s.group = { id: 'g1', ledger_mode: 'split' };
  s.mutate.mockClear();
  s.flush.mockClear();
  s.rpc.mockReset();
  s.report.mockClear();
  s.reminders.mockClear();
  s.replan.mockClear();
  s.remove.mockClear();
  s.auth = { session: { user: { id: 'u1' } }, profile: { id: 'p1' } };
});

describe('useGroupRecurring', () => {
  it('returns the materialised rules and the loading flag from hydration', () => {
    expect(render(() => mod.useGroupRecurring('g1'))).toEqual({
      rules: [{ id: 'r1', payer: 'm1', groupId: 'g1' }],
      isLoading: false,
    });
    s.hydrated = false;
    expect(render(() => mod.useGroupRecurring('g1')).isLoading).toBe(true);
  });
});

const template = {
  description: ' Rent ',
  category: null,
  currency: 'INR',
  amount: 2000n,
  splitParams: { kind: 'equal' },
  participants: ['m1', 'm2'],
  payers: { m1: 2000n },
  notes: null,
} as never;
const when = { frequency: 'monthly', interval: 1, anchorDate: '2026-12-01' } as never;

describe('useCreateGroupRecurring', () => {
  it('queues a create for a split group and re-plans reminders on success', async () => {
    const m = render(() => mod.useCreateGroupRecurring('g1')) as unknown as CapturedMutation<
      unknown,
      string
    >;
    await expect(m.mutationFn({ ruleId: 'r9', template, when })).resolves.toBe('r9');
    const [kind, group, payload] = s.mutate.mock.calls[0]!;
    expect(kind).toBe(MutationKind.GroupRecurringCreate);
    expect(group).toBe('g1');
    expect(payload).toMatchObject({ ruleId: 'r9', description: 'Rent', splitType: 'equal' });
    m.onSuccess?.();
    expect(s.replan).toHaveBeenCalled();
  });
  it('turns the split into a pool split in a pooled group', async () => {
    s.group = { id: 'g1', ledger_mode: 'pool' };
    const m = render(() => mod.useCreateGroupRecurring('g1')) as unknown as CapturedMutation<
      unknown,
      string
    >;
    await m.mutationFn({ ruleId: 'r9', template, when });
    expect(s.mutate.mock.calls[0]![2]).toMatchObject({ splitType: 'exact' });
  });
});

describe('useUpdateGroupRecurring', () => {
  it('queues the patch for one rule', async () => {
    const m = render(() => mod.useUpdateGroupRecurring('g1')) as unknown as CapturedMutation;
    await m.mutationFn({ ruleId: 'r1', patch: { paused: true } });
    expect(s.mutate).toHaveBeenCalledWith(MutationKind.GroupRecurringUpdate, 'g1', {
      ruleId: 'r1',
      patch: { paused: true },
    });
    m.onSuccess?.();
    expect(s.replan).toHaveBeenCalled();
  });
});

const settle = () => new Promise((r) => setTimeout(r, 0));

describe('useRecurringCatchUp', () => {
  it('asks the server once per user and pulls when something was generated', async () => {
    s.rpc.mockResolvedValue({ data: { generated: 2 }, error: null });
    render(() => mod.useRecurringCatchUp());
    await settle();
    expect(s.rpc).toHaveBeenCalledWith('waves_generate_my_recurring_expenses', {
      p_today: '2026-12-17',
    });
    expect(s.flush).toHaveBeenCalledTimes(1);
    render(() => mod.useRecurringCatchUp());
    await settle();
    expect(s.rpc).toHaveBeenCalledTimes(1);
  });
  it('does not pull when nothing was generated or the call errored', async () => {
    s.rpc.mockResolvedValueOnce({ data: { generated: 0 }, error: null });
    render(() => mod.useRecurringCatchUp());
    await settle();
    resetHarness();
    s.rpc.mockResolvedValueOnce({ data: null, error: { message: 'x' } });
    render(() => mod.useRecurringCatchUp());
    await settle();
    expect(s.flush).not.toHaveBeenCalled();
  });
  it('reports a thrown call and skips with no user or before hydration', async () => {
    s.rpc.mockRejectedValue(new Error('offline'));
    render(() => mod.useRecurringCatchUp());
    await settle();
    expect(s.report).toHaveBeenCalledWith(expect.any(Error), 'recurring.catchUp');
    resetHarness();
    s.rpc.mockClear();
    s.auth = { session: null, profile: null };
    render(() => mod.useRecurringCatchUp());
    resetHarness();
    s.auth = { session: { user: { id: 'u2' } }, profile: null };
    s.hydrated = false;
    render(() => mod.useRecurringCatchUp());
    await settle();
    expect(s.rpc).not.toHaveBeenCalled();
  });
});

describe('useHouseholdBillReminders', () => {
  it('plans reminders for the bills this person pays, with localised copy', async () => {
    s.groups = [
      { id: 'g1', type: 'couple', name: 'Home' },
      { id: 'g2', type: 'trip', name: 'Goa' },
      { id: 'g3', type: 'family', name: 'Gone' },
    ];
    s.members.g3 = [{ ...me, left_at: '2026-01-01' }];
    render(() => mod.useHouseholdBillReminders());
    await settle();
    expect(s.reminders).toHaveBeenCalled();
    const [bills, copy] = s.reminders.mock.calls.at(-1)! as [
      { ruleId: string }[],
      {
        title: (b: unknown, k: string) => string;
        body: (b: unknown) => string;
      },
    ];
    expect(bills.map((b) => b.ruleId)).toEqual(['r1']);
    const bill = { description: 'Rent', amount: 1500n, currency: 'INR', groupId: 'g1' };
    expect(copy.title(bill, 'today')).toBe('Today: Rent');
    expect(copy.title(bill, 'ahead')).toBe('Soon: Rent');
    expect(copy.body(bill)).toContain('in Home');
    expect(copy.body({ ...bill, groupId: 'nope' })).toMatch(/in $/);
  });
  it('re-plans when the app comes to the foreground and removes the listener on unmount', async () => {
    render(() => mod.useHouseholdBillReminders());
    s.replan.mockClear();
    s.appListener?.('background');
    expect(s.replan).not.toHaveBeenCalled();
    s.appListener?.('active');
    expect(s.replan).toHaveBeenCalledTimes(1);
    unmount();
    expect(s.remove).toHaveBeenCalled();
  });
  it('skips planning while the engine is not hydrated', async () => {
    s.engineHydrated = false;
    s.reminders.mockClear();
    render(() => mod.useHouseholdBillReminders());
    await settle();
    expect(s.reminders).not.toHaveBeenCalled();
  });
});

describe('useMarkBillPaid', () => {
  it('posts the occurrence with the generator ids and flushes the group', async () => {
    const pay = render(() => mod.useMarkBillPaid('g1'));
    const rule = {
      id: 'r1',
      description: 'Rent',
      category: null,
      currency: 'INR',
      amount: 2000n,
      splitParams: { kind: 'equal' },
      participants: ['m1'],
      payers: { m1: 2000n },
      notes: null,
    } as never;
    await pay(rule, '2026-12-01');
    const [kind, group, payload, mutationId] = s.mutate.mock.calls[0]!;
    expect(kind).toBe(MutationKind.ExpenseCreate);
    expect(group).toBe('g1');
    expect(payload).toMatchObject({
      serialised: true,
      description: 'Rent',
      expenseDate: '2026-12-01',
      expenseId: 'uuid:hex(expense|r1|2026-12-01)',
    });
    expect(mutationId).toBe('uuid:hex(mutation|r1|2026-12-01)');
    expect(s.flush).toHaveBeenCalledWith(['g1']);
  });
});
