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
  mutate: vi.fn(async (..._a: unknown[]) => undefined),
  members: [] as Record<string, unknown>[],
  expenses: [] as Record<string, unknown>[],
  dependents: [] as { id: string; name: string }[],
  tags: new Map<string, string>(),
  spending: vi.fn((..._a: unknown[]) => ({ month: {}, all: {} })),
  viewer: 'p1' as string | null,
  myMember: 'm1' as string | null,
  records: [] as { id: string; kind?: string; fields?: Record<string, unknown> }[],
  upsert: vi.fn(async (..._a: unknown[]) => undefined),
  clock: vi.fn(async (v: string) => `clock:${v}`),
  agenda: vi.fn((store: unknown, now: number) => ({ store, now })),
}));

vi.mock('@waves/core', async (orig) => ({
  ...(await orig<typeof import('@waves/core')>()),
  materialiseDependents: (_m: unknown, _q: unknown, o: { meId: string | null }) =>
    s.dependents.map((d) => ({ ...d, meId: o.meId })),
  materialiseExpenseDependents: () => s.tags,
  dependentSpending: s.spending,
  buildAgenda: s.agenda,
  encodeReminder: (d: unknown) => ({ encoded: d }),
  encodeStatus: (d: unknown) => ({ status: d }),
  decodeStatus: (r: { fields: Record<string, unknown> }) => r.fields,
  statusId: (rid: string, mid: string, date: string) => `${rid}:${mid}:${date}`,
}));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'new-id' }));
vi.mock('@/data/hooks', () => ({
  useGroup: () => ({
    members: { data: s.members },
    expenses: { data: s.expenses },
    everyone: { data: s.members },
  }),
  memberLookup: (rows: { id: string }[]) => new Map(rows.map((r) => [r.id, r])),
}));
vi.mock('@/data/personalWealth', () => ({ useMyMemberId: () => s.myMember }));
vi.mock('@/lib/auth', () => ({ useViewerId: () => s.viewer }));
vi.mock('@/i18n', () => ({
  useStrings: () => ({ t: { misc: { someone: 'Someone', memberLeft: 'left' } } }),
}));
vi.mock('@/lib/memberName', () => ({
  memberNameFor: (m: { id: string }) => `name:${m.id}`,
  memberNameById: (lookup: Map<string, unknown>, id: string, o: { someone: string }) =>
    lookup.has(id) ? `name:${id}` : o.someone,
}));
vi.mock('@/e2ee/runtime', () => ({
  clockId: s.clock,
  e2eeSpace: {
    subscribe: () => () => undefined,
    version: 3,
    snapshot: () => s.records,
    upsert: s.upsert,
  },
}));
vi.mock('@/sync', () => ({ useSync: () => ({ mirror: {}, queue: [], mutate: s.mutate }) }));

const fam = await import('../src/data/familyDependents');
const rem = await import('../src/data/familyReminders');

beforeEach(() => {
  resetHarness();
  s.mutate.mockClear();
  s.upsert.mockClear();
  s.spending.mockClear();
  s.viewer = 'p1';
  s.myMember = 'm1';
  s.records = [];
  s.members = [
    { id: 'm0', profile_id: 'p1', left_at: '2026-01-01', role: 'admin' },
    { id: 'm1', profile_id: 'p1', left_at: null, role: 'admin' },
    { id: 'm2', profile_id: 'p2', left_at: null, role: 'member' },
    { id: 'g1', profile_id: null, left_at: null, role: 'member' },
  ];
  s.dependents = [
    { id: 'd1', name: 'Asha' },
    { id: 'd2', name: '' },
  ];
  s.tags = new Map([
    ['e1', 'd1'],
    ['e2', 'gone'],
    ['e3', 'd2'],
  ]);
});

describe('family viewer and dependents', () => {
  it('finds my live membership and admin role', () => {
    expect(render(() => fam.useFamilyViewer('g'))).toEqual({ meId: 'm1', isAdmin: true });
    s.viewer = 'p2';
    expect(render(() => fam.useFamilyViewer('g'))).toEqual({ meId: 'm2', isAdmin: false });
    s.viewer = null;
    expect(render(() => fam.useFamilyViewer('g'))).toEqual({ meId: null, isAdmin: false });
  });
  it('reads dependents for me and names only tags of dependents still here', () => {
    expect(render(() => fam.useDependents('g'))[0]).toMatchObject({ id: 'd1', meId: 'm1' });
    expect(render(() => fam.useExpenseDependentTags('g'))).toBe(s.tags);
    expect([...render(() => fam.useExpenseForNames('g'))]).toEqual([['e1', 'Asha']]);
  });
  it('totals spending from live expenses only', () => {
    s.expenses = [
      {
        id: 'e1',
        deleted_at: null,
        currentVersion: { expense_date: '2026-12-01', currency: 'INR', amount: '100' },
      },
      { id: 'e2', deleted_at: '2026-12-02', currentVersion: {} },
      { id: 'e3', deleted_at: null, currentVersion: null },
    ];
    render(() => fam.useDependentSpending('g', 'd1'));
    const [live, tags, dep, today] = s.spending.mock.calls[0]!;
    expect(live).toEqual([{ id: 'e1', date: '2026-12-01', currency: 'INR', amount: '100' }]);
    expect(tags).toBe(s.tags);
    expect(dep).toBe('d1');
    expect(today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it('queues relationship, dependent save/remove and the "for" tag', async () => {
    const rel = render(() => fam.useSetRelationship('g')) as unknown as CapturedMutation;
    await rel.mutationFn({ memberId: 'm2', relationship: 'spouse' });
    const save = render(() => fam.useSaveDependent('g')) as unknown as CapturedMutation<
      Record<string, unknown>,
      string
    >;
    await expect(
      save.mutationFn({ name: 'Ravi', relationship: 'son', birthYear: 2019 }),
    ).resolves.toBe('new-id');
    await expect(
      save.mutationFn({ id: 'd1', name: 'Asha', relationship: 'daughter', birthYear: null }),
    ).resolves.toBe('d1');
    const remove = render(() => fam.useRemoveDependent('g')) as unknown as CapturedMutation;
    await remove.mutationFn('d1');
    const tag = render(() => fam.useTagExpenseFor('g')) as unknown as CapturedMutation;
    await tag.mutationFn({ expenseId: 'e1', dependentId: null });
    expect(s.mutate.mock.calls).toEqual([
      [MutationKind.MemberRelationshipSet, 'g', { memberId: 'm2', relationship: 'spouse' }],
      [
        MutationKind.DependentSet,
        'g',
        { id: 'new-id', name: 'Ravi', relationship: 'son', birthYear: 2019 },
      ],
      [
        MutationKind.DependentSet,
        'g',
        { id: 'd1', name: 'Asha', relationship: 'daughter', birthYear: null },
      ],
      [MutationKind.DependentRemove, 'g', { id: 'd1' }],
      [MutationKind.ExpenseDependentSet, 'g', { expenseId: 'e1', dependentId: null }],
    ]);
  });
});

describe('family reminders', () => {
  it('builds the agenda from the space store and clears its minute timer', () => {
    s.records = [{ id: 'r1' }, { id: 'r2' }];
    const clear = vi.spyOn(globalThis, 'clearInterval');
    const agenda = render(() => rem.useReminderAgenda('g')) as unknown as {
      store: Record<string, unknown>;
      now: number;
    };
    expect(Object.keys(agenda.store)).toEqual(['r1', 'r2']);
    expect(typeof agenda.now).toBe('number');
    unmount();
    expect(clear).toHaveBeenCalled();
    clear.mockRestore();
  });

  it('creates an encrypted reminder as me', async () => {
    const w = render(() => rem.useReminderWrites('g'));
    expect(w.ready).toBe(true);
    await w.create({ title: 'Vaccine' } as never);
    expect(s.upsert).toHaveBeenCalledWith(
      'g',
      { memberId: 'm1', clockId: 'clock:p1' },
      'new-id',
      'reminder',
      { encoded: { title: 'Vaccine' } },
      'family_reminder',
    );
  });

  it('answers an occurrence, keeping the other field of the live record', async () => {
    s.records = [{ id: 'r1:m1:2026-12-20', fields: { response: 'accepted', doneAt: null } }];
    const w = render(() => rem.useReminderWrites('g'));
    await w.answer('r1', '2026-12-20', { done: true });
    const [, , id, kind, payload] = s.upsert.mock.calls[0]! as [
      string,
      unknown,
      string,
      string,
      { status: Record<string, unknown> },
    ];
    expect(id).toBe('r1:m1:2026-12-20');
    expect(kind).toBe('reminder_status');
    expect(payload.status).toMatchObject({ reminderId: 'r1', response: 'accepted' });
    expect(typeof payload.status.doneAt).toBe('string');
    await w.answer('r2', '2026-12-21', { response: 'declined' });
    expect((s.upsert.mock.calls[1]![4] as { status: unknown }).status).toEqual({
      reminderId: 'r2',
      memberId: 'm1',
      date: '2026-12-21',
      response: 'declined',
      doneAt: null,
    });
  });

  it('refuses to write before the space is ready', async () => {
    s.myMember = null;
    const w = render(() => rem.useReminderWrites('g'));
    expect(w.ready).toBe(false);
    await expect(w.create({} as never)).rejects.toThrow('not ready');
  });

  it('lists people with the app and names anyone', () => {
    const { people, nameOf } = render(() => rem.useFamilyPeople('g'));
    expect(people.map((p) => p.id)).toEqual(['m0', 'm1', 'm2']);
    expect(people[0]!.name).toBe('name:m0');
    expect(nameOf('m2')).toBe('name:m2');
    expect(nameOf('nobody')).toBe('Someone');
  });
});
