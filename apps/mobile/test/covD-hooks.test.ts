/**
 * Branches of `src/data/hooks.ts` the other hook suites leave out: the demo
 * group folded into reads, pair / settled-people / synced-loan ledgers from a
 * real mirror, the fetched (React Query) reads' keys and gates, and the
 * member-link / family-invite / resplit / voice-agent mutations, including a
 * demo write being refused.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MutationKind, SyncTable } from '@waves/core';

import {
  expenseRow,
  groupRow,
  memberRow,
  mirrorOf,
  query,
  queueOf,
  render,
  resetHarness,
  resetSync,
  settlementRow,
  sync,
  syncModule,
  type CapturedMutation,
  type CapturedQuery,
} from './support/hookHarness';

vi.mock('@/lib/events', () => ({ track: vi.fn(), trackFeature: vi.fn() }));
vi.mock('react', async () => {
  const h = await import('./support/hookHarness');
  return { ...h.fakeReact, default: h.fakeReact };
});
vi.mock(
  '@tanstack/react-query',
  async () => (await import('./support/hookHarness')).fakeReactQuery,
);
vi.mock('@/sync', async () => (await import('./support/hookHarness')).fakeSync);
vi.mock('@/lib/smsDraftStore', async () =>
  (await import('./support/memoryDraftStore')).memoryDraftStoreModule(),
);
vi.mock('@/lib/companiesEnabled', async () => ({
  COMPANIES_ENABLED: true,
  ...(await import('../src/lib/companiesGate')),
}));
vi.mock('expo-crypto', () => ({ randomUUID: vi.fn(() => 'uuid-x') }));
vi.mock('@/i18n', () => ({ deviceCountry: () => 'IN', deviceDefaultCurrency: () => 'INR' }));

const h = vi.hoisted(() => ({
  auth: {
    session: { user: { id: 'owner' } } as { user: { id: string } } | null,
    profile: { id: 'p-me', country_code: 'IN' } as { id: string; country_code?: string } | null,
  },
  demo: false,
  lastKnown: null as boolean | null,
  remember: vi.fn(),
  rpc: vi.fn(),
  report: vi.fn(),
}));
vi.mock('@/lib/auth', () => ({
  useAuth: () => h.auth,
  useViewerId: () => h.auth.profile?.id ?? null,
}));
vi.mock('@/demo/useDemoActive', () => ({ useDemoActive: () => h.demo }));
vi.mock('@/lib/voiceAgentLastKnown', () => ({
  rememberVoiceAgentStatus: h.remember,
  useVoiceAgentLastKnown: () => h.lastKnown,
}));
vi.mock('@/lib/observability', () => ({ reportHandled: h.report }));
vi.mock('@/lib/backend', () => ({
  backend: { channel: vi.fn(), removeChannel: vi.fn(), rpc: h.rpc },
}));

const api = vi.hoisted(() => {
  const names = [
    'createGroup',
    'deleteGroup',
    'fetchBalances',
    'fetchGroupCurrencyReadiness',
    'setGroupConvert',
    'fetchExpenseVersions',
    'fetchItemClaims',
    'fetchOpenReceipts',
    'fetchReceipt',
    'fetchMemberClaims',
    'decideMemberClaim',
    'claimMemberAsMe',
    'cancelMemberLink',
    'decideMemberLink',
    'fetchGroupMemberLinks',
    'addCompanyPastPeople',
    'fetchCompanyPastPeople',
    'fetchMemberLinkCandidates',
    'fetchMyMemberLinks',
    'fetchGroupInvites',
    'answerGroupInvite',
    'answerFamilyInvite',
    'cancelFamilyInvite',
    'fetchGroupFamilyInvites',
    'fetchMyFamilyInvites',
    'inviteFamilyByPhone',
    'mergeMemberInto',
    'requestMemberLink',
    'recordSettlement',
    'leaveGroup',
    'removeMember',
    'setCompanyEmployment',
    'setCompanyEmploymentType',
    'resplitDeparted',
    'undoResplit',
    'updateGroup',
    'updateMember',
    'setMemberRole',
    'removeExpenseReceipt',
  ];
  return Object.fromEntries(
    names.map((n) => [n, vi.fn(async (...args: unknown[]) => ({ ok: true, call: n, args }))]),
  ) as Record<string, ReturnType<typeof vi.fn>>;
});
vi.mock('@/data/api', () => api);
vi.mock('@/lib/storage', () => ({ putImage: vi.fn(), removeRestrictedImage: vi.fn() }));
vi.mock('@/lib/image', () => ({ pickAlbumPhoto: vi.fn() }));

const hooks = await import('../src/data/hooks');
const { DEMO_GROUP_ID } = await import('../src/demo/ids');
const { isViewer } = await import('../src/data/types');
const { DemoWriteBlockedError } = await import('../src/demo/guard');

const ME = 'p-me';

function mutation<I = unknown, O = unknown>(hook: () => unknown) {
  return render(hook) as CapturedMutation<I, O> & {
    onSuccess?: (data?: unknown, vars?: unknown) => unknown;
  };
}
function fetched(hook: () => unknown) {
  return render(hook) as CapturedQuery & { options: Record<string, unknown> };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  resetHarness();
  resetSync();
  h.demo = false;
  h.lastKnown = null;
  h.remember.mockClear();
  h.rpc.mockReset();
  h.report.mockClear();
  h.auth = {
    session: { user: { id: 'owner' } },
    profile: { id: ME, country_code: 'IN' },
  };
  for (const fn of Object.values(api)) fn.mockClear();
});

// ─────────────────────────────────────────────── local reads ──

function twoPersonGroup(id: string, extra: Record<string, unknown> = {}) {
  return {
    [SyncTable.Groups]: [groupRow(id, extra)],
    [SyncTable.GroupMembers]: [
      memberRow(`${id}-me`, id, ME),
      memberRow(`${id}-ravi`, id, 'p-ravi'),
      memberRow(`${id}-ghost`, id, null),
    ],
  };
}

describe('groups and members', () => {
  it('adds the demo group to the list when the demo is on, and filters company groups from writes', () => {
    sync.mirror = mirrorOf({
      [SyncTable.Groups]: [groupRow('trip'), groupRow('co', { type: 'company' })],
    });
    h.demo = true;
    const ids = render(() => hooks.useGroups()).data.map((g) => g.id);
    expect(ids).toEqual(expect.arrayContaining(['trip', 'co', DEMO_GROUP_ID]));
    const writable = render(() => hooks.useExpenseGroups()).data.map((g) => g.id);
    expect(writable).toContain('trip');
    expect(writable).not.toContain('co');
  });

  it('collects every shown group’s members', () => {
    sync.mirror = mirrorOf({
      [SyncTable.Groups]: [groupRow('a'), groupRow('b')],
      [SyncTable.GroupMembers]: [memberRow('a1', 'a', ME), memberRow('b1', 'b', 'p2')],
    });
    expect(
      render(() => hooks.useAllGroupMembers())
        .map((m) => m.id)
        .sort(),
    ).toEqual(['a1', 'b1']);
  });

  it('reads a mute (queued or not) and refuses to mute signed out', async () => {
    expect(render(() => hooks.useGroupMuted('g'))).toBe(false);
    const set = mutation<{ groupId: string; muted: boolean }, string>(() =>
      hooks.useSetGroupMute(),
    );
    await set.mutationFn({ groupId: 'g', muted: true });
    const [kind, , payload] = sync.mutate.mock.calls[0]!;
    expect(kind).toBe(MutationKind.GroupMuteSet);
    expect(payload).toMatchObject({ groupId: 'g' });
    await set.mutationFn({ groupId: 'g', muted: false });
    expect(sync.mutate.mock.calls[1]![0]).toBe(MutationKind.GroupMuteClear);
    expect(Object.keys(sync.mutate.mock.calls[1]![2] as object)).toEqual(['muteId']);
    h.auth = { session: null, profile: null };
    expect(render(() => hooks.useGroupMuted('g'))).toBe(false);
    const out = mutation<{ groupId: string; muted: boolean }>(() => hooks.useSetGroupMute());
    await expect(out.mutationFn({ groupId: 'g', muted: true })).rejects.toThrow('Sign in');
  });

  it('local read flags follow hydration and sync status, refetch flushes', () => {
    sync.hydrated = false;
    sync.status = 'syncing';
    const read = render(() => hooks.useGroups());
    expect(read.isLoading).toBe(true);
    expect(read.isFetching).toBe(true);
    read.refetch();
    expect(sync.flush).toHaveBeenCalled();
  });
});

describe('demo-backed reads', () => {
  it('the home summary carries the demo group’s card but not its money', () => {
    h.demo = true;
    const summary = render(() => hooks.useHomeSummary(ME));
    expect(summary.hasLedger(DEMO_GROUP_ID)).toBe(true);
    expect(summary.lastActivityFor(DEMO_GROUP_ID)).toBeGreaterThan(0);
    expect(summary.memberCountFor(DEMO_GROUP_ID)).toBeGreaterThan(1);
    expect(summary.totals).toEqual([]);
  });

  it('useGroup on the demo id serves the fixture only while the demo is on', () => {
    h.demo = true;
    const on = render(() => hooks.useGroup(DEMO_GROUP_ID));
    expect(on.group.data?.id).toBe(DEMO_GROUP_ID);
    expect(on.members.data?.length).toBeGreaterThan(1);
    h.demo = false;
    const off = render(() => hooks.useGroup(DEMO_GROUP_ID));
    expect(off.group.data ?? null).toBeNull();
    expect(off.members.data).toEqual([]);
  });

  it('pair balances include the demo friends when the demo is on', () => {
    h.demo = true;
    const members = render(() => hooks.useGroup(DEMO_GROUP_ID)).members.data!;
    const friend = members.find((m) => !isViewer(m, ME))!;
    const view = render(() => hooks.usePairBalances(ME, friend.id)).data;
    expect(view.groups.map((g) => g.groupId)).toContain(DEMO_GROUP_ID);
  });
});

describe('pair, settled people and synced loans', () => {
  beforeEach(() => {
    sync.mirror = mirrorOf({
      ...twoPersonGroup('g1', { simplify_debts: true }),
      [SyncTable.Expenses]: [
        expenseRow('e1', 'g1', {
          amount: 1000n,
          payer: 'g1-me',
          shares: { 'g1-me': 500n, 'g1-ravi': 500n },
        }),
        expenseRow('e2', 'g1', {
          amount: 300n,
          payer: 'g1-ghost',
          shares: { 'g1-me': 300n },
        }),
      ],
      [SyncTable.Settlements]: [
        settlementRow('s1', 'g1', { from: 'g1-ravi', to: 'g1-me', amount: 100n }),
      ],
    });
  });

  it('usePairBalances: what Ravi owes me, with the group’s meta', () => {
    const view = render(() => hooks.usePairBalances(ME, 'p-ravi')).data;
    expect(view.groups).toHaveLength(1);
    expect(view.groups[0]).toMatchObject({
      groupId: 'g1',
      simplify: true,
      otherMemberId: 'g1-ravi',
      otherHasLeft: false,
      viewerMemberId: 'g1-me',
      otherName: 'Name g1-ravi',
      otherIsGhost: false,
    });
    expect(view.pair.totals[0]).toMatchObject({ currency: 'INR' });
    expect(render(() => hooks.usePairBalances(null, 'x')).data.groups).toEqual([]);
    expect(render(() => hooks.usePairBalances(ME, 'nobody')).data.groups).toEqual([]);
  });

  it('useSettledPeople lists everyone square, skipping owed keys and me', () => {
    const all = render(() => hooks.useSettledPeople(ME, new Set()));
    expect(all.map((p) => p.display_name).sort()).toEqual(['Ghost g1-ghost', 'Name g1-ravi']);
    expect(all.find((p) => p.is_ghost)?.profile_id).toBeNull();
    const owed = new Set([all[0]!.person_key]);
    expect(render(() => hooks.useSettledPeople(ME, owed))).toHaveLength(1);
    expect(render(() => hooks.useSettledPeople(null, new Set()))).toEqual([]);
  });

  it('useSyncedLoanNets nets each linked group once and knows which groups exist', () => {
    const link = { groupId: 'g1', myMemberId: 'g1-me', otherMemberId: 'g1-ravi' };
    const out = render(() =>
      hooks.useSyncedLoanNets(ME, [link, link, { ...link, groupId: 'gone' }]),
    );
    expect([...out.groups]).toEqual(['g1']);
    expect([...out.nets.keys()]).toEqual(['g1']);
    expect(out.nets.get('g1')!.get('INR')).toBe(400n);
    const none = render(() => hooks.useSyncedLoanNets(ME, []));
    expect(none.nets.size).toBe(0);
  });

  it('people balances and owed-by-group read the same contributions', () => {
    const people = render(() => hooks.usePeopleBalances(ME)).data;
    expect(people.length).toBeGreaterThan(0);
    const owed = render(() => hooks.useOwedByGroup(ME, 'owed' as never));
    expect(owed.isLoading).toBe(false);
  });

  it('activity reads answer for a profile and stay empty when disabled', () => {
    expect(render(() => hooks.useRecentActivity(ME, false))).toEqual([]);
    expect(Array.isArray(render(() => hooks.useRecentActivity(ME)))).toBe(true);
    expect(typeof render(() => hooks.useNewestActivityFromOthers(ME))).toBe('number');
    expect(render(() => hooks.useNewestActivityFromOthersByGroup(ME))).toBeInstanceOf(Map);
    expect(render(() => hooks.useGhostMergePersonIds()).size).toBe(0);
  });

  it('a queued group shows up in the members collection too', () => {
    sync.queue = queueOf({
      id: 'qg',
      kind: MutationKind.GroupCreate,
      scope: 'qg',
      payload: { name: 'New', currency: 'INR' },
    });
    expect(render(() => hooks.useGroups()).data.map((g) => g.id)).toContain('qg');
  });
});

// ─────────────────────────────────────────── fetched reads ──

describe('fetched reads: keys, gates and query functions', () => {
  const cases: [string, () => unknown, string, unknown[]][] = [
    ['claims', () => hooks.useMemberClaims('g'), 'fetchMemberClaims', ['g']],
    ['links', () => hooks.useGroupMemberLinks('g'), 'fetchGroupMemberLinks', ['g']],
    ['invites', () => hooks.useGroupInvites('g'), 'fetchGroupInvites', ['g']],
    ['family', () => hooks.useGroupFamilyInvites('g'), 'fetchGroupFamilyInvites', ['g']],
    [
      'candidates',
      () => hooks.useMemberLinkCandidates('g', true),
      'fetchMemberLinkCandidates',
      ['g'],
    ],
    ['past', () => hooks.useCompanyPastPeople('g', true), 'fetchCompanyPastPeople', ['g']],
    [
      'readiness',
      () => hooks.useGroupCurrencyReadiness('g', true),
      'fetchGroupCurrencyReadiness',
      ['g'],
    ],
  ];
  it.each(cases)(
    '%s asks the API for the group, and is off for the demo group',
    async (_n, hook, fn, args) => {
      const q = fetched(hook);
      expect(q.options.enabled).toBe(true);
      await q.options.queryFn();
      expect(api[fn]).toHaveBeenCalledWith(...args);
    },
  );
  it('the demo group and an empty id are never fetched', () => {
    expect(fetched(() => hooks.useMemberClaims(DEMO_GROUP_ID)).options.enabled).toBe(false);
    expect(fetched(() => hooks.useGroupInvites('')).options.enabled).toBe(false);
    expect(fetched(() => hooks.useGroupFamilyInvites('g', false)).options.enabled).toBe(false);
    expect(fetched(() => hooks.useMemberLinkCandidates('g', false)).options.enabled).toBe(false);
    expect(
      fetched(() => hooks.useGroupCurrencyReadiness(DEMO_GROUP_ID, true)).options.enabled,
    ).toBe(false);
  });
  it('my links and family invites need someone signed in', async () => {
    const mine = fetched(() => hooks.useMyMemberLinks());
    expect(mine.options.enabled).toBe(true);
    expect(mine.options.queryFn).toBe(api.fetchMyMemberLinks);
    expect(fetched(() => hooks.useMyFamilyInvites(false)).options.enabled).toBe(false);
    h.auth = { session: null, profile: null };
    expect(fetched(() => hooks.useMyMemberLinks()).options.enabled).toBe(false);
    expect(fetched(() => hooks.useMyFamilyInvites()).options.enabled).toBe(false);
  });
});

// ─────────────────────────────────────────── mutations ──

describe('member links, claims and invites', () => {
  it('each write calls its RPC and invalidates what it changed', async () => {
    const calls: [() => unknown, unknown, string][] = [
      [() => hooks.useDecideMemberClaim('g'), { claimId: 'c', approve: true }, 'decideMemberClaim'],
      [() => hooks.useClaimMemberAsMe('g'), 'm1', 'claimMemberAsMe'],
      [
        () => hooks.useMergeMemberInto('g'),
        { memberId: 'a', intoMemberId: 'b' },
        'mergeMemberInto',
      ],
      [
        () => hooks.useRequestMemberLink('g'),
        { memberId: 'a', targetProfileId: 'p' },
        'requestMemberLink',
      ],
      [() => hooks.useCancelMemberLink('g'), 'req', 'cancelMemberLink'],
      [() => hooks.useInviteFamilyByPhone('g'), '+911234', 'inviteFamilyByPhone'],
      [() => hooks.useCancelFamilyInvite('g'), 'inv', 'cancelFamilyInvite'],
      [() => hooks.useAddCompanyPastPeople('g'), ['m1'], 'addCompanyPastPeople'],
      [() => hooks.useRemoveMember('g'), 'm1', 'removeMember'],
      [() => hooks.useSetEmploymentType('g'), { memberId: 'm1' }, 'setCompanyEmploymentType'],
      [() => hooks.useSetCompanyEmployment('g'), { memberId: 'm1' }, 'setCompanyEmployment'],
      [() => hooks.useUndoResplit('g'), { batchId: 'b1' }, 'undoResplit'],
      [() => hooks.useSetGroupConvert('g'), true, 'setGroupConvert'],
    ];
    for (const [hook, input, fn] of calls) {
      query.client.invalidateQueries.mockClear();
      const m = mutation(hook);
      await m.mutationFn(input);
      expect(api[fn]).toHaveBeenCalled();
      await m.onSuccess?.(undefined, input);
      await tick();
      expect(query.client.invalidateQueries).toHaveBeenCalled();
    }
    expect(api.decideMemberClaim).toHaveBeenCalledWith('c', true);
    expect(api.inviteFamilyByPhone).toHaveBeenCalledWith('g', '+911234');
    expect(api.setGroupConvert).toHaveBeenCalledWith('g', true);
  });

  it('answering an invite or link refreshes groups only when accepted (and ok)', async () => {
    for (const hook of [() => hooks.useDecideMemberLink(), () => hooks.useAnswerGroupInvite()]) {
      const m = mutation(hook);
      await m.mutationFn({ requestId: 'r', accept: true });
      query.client.invalidateQueries.mockClear();
      await m.onSuccess?.({ ok: true }, { requestId: 'r', accept: false });
      expect(query.client.invalidateQueries).toHaveBeenCalledTimes(1);
      await m.onSuccess?.({ ok: true }, { requestId: 'r', accept: true });
      expect(query.client.invalidateQueries).toHaveBeenLastCalledWith({
        queryKey: hooks.keys.groups,
      });
    }
    const fam = mutation(() => hooks.useAnswerFamilyInvite());
    await fam.mutationFn({ inviteId: 'i', accept: true });
    expect(api.answerFamilyInvite).toHaveBeenCalledWith('i', true);
    query.client.invalidateQueries.mockClear();
    await fam.onSuccess?.({ ok: false }, { inviteId: 'i', accept: true });
    expect(query.client.invalidateQueries).toHaveBeenCalledTimes(1);
    await fam.onSuccess?.({ ok: true }, { inviteId: 'i', accept: true });
    expect(query.client.invalidateQueries).toHaveBeenCalledTimes(3);
  });

  it('every demo-group write is refused and opens the demo gate', async () => {
    const gate = await import('../src/demo/gateStore');
    const opened = vi.fn();
    const off = gate.subscribeDemoGate(opened);
    const writes: [() => unknown, unknown][] = [
      [() => hooks.useDecideMemberClaim(DEMO_GROUP_ID), { claimId: 'c', approve: true }],
      [() => hooks.useClaimMemberAsMe(DEMO_GROUP_ID), 'm'],
      [() => hooks.useMergeMemberInto(DEMO_GROUP_ID), { memberId: 'a', intoMemberId: 'b' }],
      [() => hooks.useRequestMemberLink(DEMO_GROUP_ID), { memberId: 'a', targetProfileId: 'p' }],
      [() => hooks.useCancelMemberLink(DEMO_GROUP_ID), 'r'],
      [() => hooks.useInviteFamilyByPhone(DEMO_GROUP_ID), '+91'],
      [() => hooks.useRemoveMember(DEMO_GROUP_ID), 'm'],
      [() => hooks.useLeaveGroup(DEMO_GROUP_ID), 'm'],
      [() => hooks.useDeleteGroup(DEMO_GROUP_ID), undefined],
      [() => hooks.useSetEmploymentType(DEMO_GROUP_ID), {}],
      [() => hooks.useSetCompanyEmployment(DEMO_GROUP_ID), {}],
      [() => hooks.useResplitDeparted(DEMO_GROUP_ID), { memberId: 'm', items: [] }],
      [() => hooks.useUndoResplit(DEMO_GROUP_ID), { batchId: 'b' }],
    ];
    for (const [hook, input] of writes) {
      await expect(mutation(hook).mutationFn(input)).rejects.toBeInstanceOf(DemoWriteBlockedError);
    }
    expect(opened).toHaveBeenCalledTimes(writes.length);
    off();
    for (const fn of Object.values(api)) expect(fn).not.toHaveBeenCalled();
  });
});

describe('leave and delete', () => {
  it('leaving with unsent work is held back until the flush lands', async () => {
    sync.queue = queueOf({
      id: 'q1',
      kind: MutationKind.ExpenseDelete,
      scope: 'g',
      payload: { expenseId: 'e' },
    });
    sync.flushGroup.mockResolvedValueOnce(false);
    const leave = mutation<string>(() => hooks.useLeaveGroup('g'));
    await expect(leave.mutationFn('m1')).rejects.toBeInstanceOf(hooks.LeaveUnsentError);
    expect(api.leaveGroup).not.toHaveBeenCalled();
    await leave.mutationFn('m1');
    expect(api.leaveGroup).toHaveBeenCalledWith('m1');
  });

  it('leaving navigates away first, then forgets the group', async () => {
    const onLeft = vi.fn();
    const leave = mutation<string>(() => hooks.useLeaveGroup('g', onLeft));
    await leave.mutationFn('m1');
    leave.onSuccess?.();
    expect(onLeft).toHaveBeenCalled();
    expect(sync.forgetGroup).toHaveBeenCalledWith('g');
  });

  it('a group never synced is deleted locally; one that landed meanwhile is deleted on the server', async () => {
    syncModule.isGroupUnsynced.mockResolvedValue(true);
    const onDeleted = vi.fn();
    const del = mutation<void, string>(() => hooks.useDeleteGroup('g', onDeleted));
    await expect(del.mutationFn(undefined)).resolves.toBe('local');
    expect(api.deleteGroup).not.toHaveBeenCalled();
    syncModule.forgetUnsyncedGroup.mockResolvedValueOnce(false);
    del.onSuccess?.('local');
    expect(onDeleted).toHaveBeenCalled();
    await vi.waitFor(() => expect(sync.forgetGroup).toHaveBeenCalledWith('g'));
    expect(api.deleteGroup).toHaveBeenCalledWith('g');

    syncModule.forgetUnsyncedGroup.mockRejectedValueOnce(new Error('disk'));
    del.onSuccess?.('local');
    await vi.waitFor(() =>
      expect(h.report).toHaveBeenCalledWith(expect.any(Error), 'deleteGroup.unsynced'),
    );
  });

  it('a synced group is deleted on the server and forgotten here', async () => {
    const del = mutation<void, string>(() => hooks.useDeleteGroup('g'));
    await expect(del.mutationFn(undefined)).resolves.toBe('server');
    expect(api.deleteGroup).toHaveBeenCalledWith('g');
    del.onSuccess?.('server');
    expect(sync.forgetGroup).toHaveBeenCalledWith('g');
  });
});

describe('resplit and settlements', () => {
  it('a resplit keeps one batch id across retries of the same input', async () => {
    const crypto = await import('expo-crypto');
    const uuid = vi.mocked(crypto.randomUUID);
    uuid.mockClear();
    const m = mutation(() => hooks.useResplitDeparted('g'));
    const input = { memberId: 'gone', items: [] };
    await m.mutationFn(input);
    await m.mutationFn(input);
    expect(uuid).toHaveBeenCalledTimes(1);
    expect(api.resplitDeparted).toHaveBeenCalledWith('g', 'gone', [], 'uuid-x');
    query.client.invalidateQueries.mockClear();
    m.onSuccess?.();
    expect(query.client.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['notifications'] });
  });

  it('correcting a paid date calls the RPC, throws its error, flushes after', async () => {
    h.rpc.mockResolvedValueOnce({ error: null });
    const m = mutation<string>(() => hooks.useSetSettlementPaidAt('s1'));
    await m.mutationFn('2026-12-01');
    expect(h.rpc).toHaveBeenCalledWith('waves_set_settlement_paid_at', {
      p_settlement_id: 's1',
      p_paid_at: '2026-12-01',
    });
    h.rpc.mockResolvedValueOnce({ error: { message: 'not yours' } });
    await expect(m.mutationFn('2026-12-01')).rejects.toThrow('not yours');
    m.onSuccess?.();
    expect(sync.flush).toHaveBeenCalled();
  });
});

describe('voice agent', () => {
  it('reads the flag for the signed-in profile and remembers a real answer', async () => {
    query.state = { ...query.state, data: true, isSuccess: true, isPending: false } as never;
    const status = render(() => hooks.useVoiceAgentStatus());
    expect(status).toEqual({ enabled: true, ready: true, lastKnown: null });
    expect(h.remember).toHaveBeenCalledWith(ME, true);
    expect(render(() => hooks.useVoiceAgentEnabled())).toBe(true);
  });

  it('does not remember a failed read, and is ready with nobody signed in', () => {
    query.state = { ...query.state, data: undefined, isSuccess: false, isPending: true } as never;
    h.lastKnown = false;
    expect(render(() => hooks.useVoiceAgentStatus())).toEqual({
      enabled: false,
      ready: false,
      lastKnown: false,
    });
    expect(h.remember).not.toHaveBeenCalled();
    h.auth = { session: null, profile: null };
    expect(render(() => hooks.useVoiceAgentStatus()).ready).toBe(true);
  });

  it('query functions call their RPC and throw its error', async () => {
    const agent = (render(() => hooks.useVoiceAgentStatus()) as unknown as { enabled: boolean })
      .enabled;
    expect(agent).toBe(false);
    const access = fetched(() => hooks.useVoiceAccess());
    expect(access.options.queryKey).toEqual(['voiceAccess', ME]);
    h.rpc.mockResolvedValueOnce({ data: { tier: 'pro' }, error: null });
    await expect(access.options.queryFn()).resolves.toEqual({ tier: 'pro' });
    h.rpc.mockResolvedValueOnce({ data: null, error: { message: 'down' } });
    await expect(access.options.queryFn()).rejects.toThrow('down');
  });
});
