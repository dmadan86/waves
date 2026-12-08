/**
 * The flush that has to ask.
 *
 * A signed-in phone showed a full Friends tab and an empty Home at the same
 * moment: Friends reads the server over the wire, Home reads the SQLite mirror,
 * and the mirror was empty because `runFlush` decided a fresh install had
 * "nothing to do". Its guard was `batch.length === 0 && cursors are empty` —
 * true for exactly the case that most needs the network: the first launch, or a
 * sign-in on a new device into groups created elsewhere. The only place those
 * group ids live is the server, which discovers them from the caller's own
 * `group_members`; skipping the call left the mirror empty forever, since the
 * cursors it was waiting for only ever arrive through the call it skipped.
 *
 * The fix (removing that early return) shipped with no test, so this is the
 * guard. It exercises the engine against a fake network, a fake `sync` function
 * and an in-memory stand-in for SQLite that two engines share the way two app
 * launches share a disk — which is what lets the last case prove the pull is
 * durable and not just held in memory until the process dies.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  emptyMirror,
  materialiseGroups,
  MutationKind,
  SyncTable,
  type MirrorState,
  type QueuedMutation,
} from '@waves/core';

// Hoisted so the module mocks below can close over the same handles the tests
// poke at: the network verdict, the `sync` invocation, and the one shared
// "disk" every `createLocalStore()` reads and writes.
const h = vi.hoisted(() => ({
  net: vi.fn(),
  syncPreference: vi.fn(),
  invoke: vi.fn(),
  refresh: vi.fn(),
  signOut: vi.fn(),
  report: vi.fn(),
  /** Make the next disk writes/reads fail, to reach the engine's error paths. */
  faults: { writeQueue: null as Error | null, readRows: null as Error | null },
  /** Runs inside `putRows`, to act while a flush is mid-way through its disk write. */
  duringPutRows: null as null | (() => Promise<void>),
  disk: {
    rows: new Map<
      string,
      { table: string; id: string; groupId: string; seq: number; row: unknown }
    >(),
    cursors: {} as Record<string, number>,
    queue: [] as QueuedMutation[],
    retained: null as { ownerId: string; retainedAt: string } | null,
  },
}));

vi.mock('expo-network', () => ({
  getNetworkStateAsync: h.net,
  NetworkStateType: { WIFI: 'wifi', CELLULAR: 'cellular' },
}));

vi.mock('@/lib/backend', () => ({
  backend: {
    functions: { invoke: h.invoke },
    auth: { refreshSession: h.refresh, signOut: h.signOut },
  },
  backendConfigured: true,
}));

vi.mock('@/lib/syncNetwork', () => ({
  SyncNetworkPreference: { Wifi: 'wifi', Cellular: 'cellular', Both: 'both' },
  loadSyncNetworkPreference: h.syncPreference,
  // The real predicate's semantics, restated against the stub enum above — the
  // engine only asks the question, and the question is answered the same way
  // for the cloud backup (see lib/syncNetwork.tsx).
  networkAllows: (preference: string, type: string | null | undefined) =>
    preference === 'both' || type == null || preference === type,
}));

// Keep Sentry out of a unit test; the engine only ever calls `reportHandled`.
vi.mock('@/lib/observability', () => ({
  reportHandled: (error: unknown, where: string) => h.report(error, where),
}));

// A faithful-enough LocalStore: durable across instances (shared `h.disk`),
// honest about nothing else. Two `new SyncEngine()`s reading it is two launches
// reading the same phone.
vi.mock('../src/sync/store', () => ({
  createLocalStore: () => ({
    ready: async () => {},
    putRows: async (rows: { table: string; id: string }[]) => {
      for (const row of rows) h.disk.rows.set(`${row.table}:${row.id}`, row as never);
      const during = h.duringPutRows;
      h.duringPutRows = null;
      if (during) await during();
    },
    readRows: async () => {
      if (h.faults.readRows) throw h.faults.readRows;
      return [...h.disk.rows.values()];
    },
    deleteRows: async (keys: { table: string; id: string }[]) => {
      for (const key of keys) h.disk.rows.delete(`${key.table}:${key.id}`);
    },
    readCursors: async () => ({ ...h.disk.cursors }),
    writeCursors: async (cursors: Record<string, number>) => {
      h.disk.cursors = { ...cursors };
    },
    readQueue: async () => [...h.disk.queue],
    writeQueue: async (queue: QueuedMutation[]) => {
      if (h.faults.writeQueue) throw h.faults.writeQueue;
      h.disk.queue = [...queue];
    },
    readDraft: async () => null,
    writeDraft: async () => {},
    clearDraft: async () => {},
    listDrafts: async () => [],
    forgetGroup: async (groupId: string, queue: QueuedMutation[]) => {
      for (const [key, row] of [...h.disk.rows]) {
        if (row.groupId === groupId) h.disk.rows.delete(key);
      }
      delete h.disk.cursors[groupId];
      h.disk.queue = [...queue];
    },
    wipeE2ee: async () => {},
    reset: async () => {
      h.disk.rows.clear();
      h.disk.cursors = {};
      h.disk.queue = [];
      h.disk.retained = null;
    },
    // The other ending (see src/sync/retention.ts): the ledger goes because the
    // server will hand it back, the queue stays because nobody else has it, and
    // the hold is stamped with whose it is.
    retainUnsent: async (ownerId: string, retainedAt: string) => {
      h.disk.rows.clear();
      h.disk.cursors = {};
      h.disk.retained = { ownerId, retainedAt };
    },
    readRetained: async () => h.disk.retained,
    clearRetained: async () => {
      h.disk.retained = null;
    },
  }),
}));

const { SyncEngine, groupsNoLongerMine, isUnsyncedGroup } = await import('../src/sync/engine');

const online = () => h.net.mockResolvedValue({ isInternetReachable: true });
const offline = () => h.net.mockResolvedValue({ isInternetReachable: false });

/** What the `sync` function hands back on that first, group-discovering call. */
function discoveryResponse() {
  return {
    outcomes: [],
    changes: [
      {
        table: 'groups',
        groupId: 'g-goa',
        seq: 1,
        row: {
          id: 'g-goa',
          name: 'Goa Trip',
          default_currency: 'INR',
          created_at: '2026-08-01T00:00:00.000Z',
          archived_at: null,
        },
      },
      {
        table: 'group_members',
        groupId: 'g-goa',
        seq: 2,
        row: { id: 'm-me', group_id: 'g-goa', profile_id: 'p-me' },
      },
    ],
    cursors: { 'g-goa': 2 },
    serverTime: '2026-08-09T09:27:00.000Z',
  };
}

const groupIds = (mirror: MirrorState, queue: QueuedMutation[] = []) =>
  materialiseGroups(mirror, queue).map((group) => group.id);

beforeEach(() => {
  vi.clearAllMocks();
  // clearAllMocks keeps a mock's queued responses; the heal and double-failure
  // tests set them, so reset invoke outright or they leak into the next test.
  h.invoke.mockReset();
  h.refresh.mockReset();
  h.signOut.mockReset().mockResolvedValue({ error: null });
  h.syncPreference.mockResolvedValue('both');
  h.disk.rows.clear();
  h.disk.cursors = {};
  h.disk.queue = [];
  h.disk.retained = null;
  h.faults.writeQueue = null;
  h.faults.readRows = null;
  h.duringPutRows = null;
});

describe('an employee who moved to another manager', () => {
  const seed = (id: string, table: string, extra: Record<string, unknown>, seq: number) => ({
    table,
    groupId: 'g-co',
    seq,
    row: { id, group_id: 'g-co', deleted_at: null, ...extra },
  });

  it('is dropped from memory and from disk on the next sync, and nobody else is', async () => {
    online();
    h.invoke.mockResolvedValueOnce({
      data: {
        outcomes: [],
        changes: [
          seed('mine', 'group_members', { role: 'member' }, 1),
          seed('moved', 'group_members', { role: 'member' }, 2),
          seed('e1', 'company_entries', { member_id: 'mine' }, 3),
          seed('e2', 'company_entries', { member_id: 'moved' }, 4),
          seed('a2', 'company_entry_attachments', { entry_id: 'e2' }, 5),
        ],
        cursors: { 'g-co': 5 },
        serverTime: '2026-08-09T09:27:00.000Z',
      },
      error: null,
    });
    const engine = new SyncEngine();
    await engine.flush();
    expect(Object.keys(engine.getState().mirror.tables.company_entries)).toEqual(['e1', 'e2']);

    // Second sync: the server no longer lists "moved" as someone this manager may read.
    h.invoke.mockResolvedValueOnce({
      data: {
        outcomes: [],
        changes: [],
        cursors: { 'g-co': 5 },
        serverTime: '2026-08-09T09:28:00.000Z',
        companyVisible: { 'g-co': ['mine'] },
      },
      error: null,
    });
    await engine.flush();
    const { tables } = engine.getState().mirror;
    expect(Object.keys(tables.company_entries)).toEqual(['e1']);
    expect(Object.keys(tables.company_entry_attachments)).toEqual([]);
    expect(Object.keys(tables.group_members)).toEqual(['mine']);
    expect([...h.disk.rows.keys()].sort()).toEqual(['company_entries:e1', 'group_members:mine']);

    // A relaunch must not bring them back from disk.
    const relaunched = new SyncEngine();
    await relaunched.hydrate();
    expect(Object.keys(relaunched.getState().mirror.tables.company_entries)).toEqual(['e1']);
  });

  it('keeps everything when the server sends no list (older server, or a failed read)', async () => {
    online();
    h.invoke.mockResolvedValueOnce({
      data: {
        outcomes: [],
        changes: [seed('e2', 'company_entries', { member_id: 'moved' }, 1)],
        cursors: { 'g-co': 1 },
        serverTime: '2026-08-09T09:27:00.000Z',
      },
      error: null,
    });
    const engine = new SyncEngine();
    await engine.flush();
    expect(Object.keys(engine.getState().mirror.tables.company_entries)).toEqual(['e2']);
  });
});

describe('runFlush on a fresh install', () => {
  it('asks the server even though the mirror is empty and nothing is queued', async () => {
    online();
    h.invoke.mockResolvedValue({ data: discoveryResponse(), error: null });

    await new SyncEngine().flush();

    // The regression: the old guard returned here without a round trip, so the
    // groups the server would have named never arrived.
    expect(h.invoke).toHaveBeenCalledTimes(1);
    const [fn, options] = h.invoke.mock.calls[0] as [string, { body: Record<string, unknown> }];
    expect(fn).toBe('sync');
    // Empty cursors is precisely the state the old code read as "nothing to do".
    expect(options.body.cursors).toEqual({});
    expect(options.body.mutations).toEqual([]);
  });

  it('lands the discovered group where Home reads it', async () => {
    online();
    h.invoke.mockResolvedValue({ data: discoveryResponse(), error: null });

    const engine = new SyncEngine();
    await engine.flush();
    const state = engine.getState();

    // `useHomeSummary` iterates exactly this — an empty result is the empty Home.
    expect(groupIds(state.mirror)).toEqual(['g-goa']);
    expect(state.mirror.tables.group_members['m-me']).toBeDefined();
    expect(state.status).toBe('idle');
    expect(state.lastSyncedAt).toBe('2026-08-09T09:27:00.000Z');
  });

  it('persists the pull so the next launch shows the group without a network', async () => {
    online();
    h.invoke.mockResolvedValue({ data: discoveryResponse(), error: null });

    await new SyncEngine().flush(); // first launch: pulls and writes to disk

    // Second launch: hydrate from the shared disk, no flush, no network.
    const relaunched = new SyncEngine();
    await relaunched.hydrate();

    expect(h.invoke).toHaveBeenCalledTimes(1); // hydrate must not hit the wire
    expect(groupIds(relaunched.getState().mirror)).toEqual(['g-goa']);
    expect(relaunched.getState().mirror.cursors['g-goa']).toBe(2);
  });

  it('pulls from the start again when the caps on record differ from this build, once', async () => {
    const AsyncStorage = (await import('@react-native-async-storage/async-storage')).default;
    const { SYNC_CAPS } = await import('@waves/core');
    online();
    h.invoke.mockResolvedValue({ data: discoveryResponse(), error: null });
    // A phone whose rows were pulled while it declared nothing (or something else): cursor kept on disk.
    await AsyncStorage.removeItem('waves.sync.caps');
    h.disk.cursors = { 'g-goa': 9 };
    const first = new SyncEngine();
    await first.hydrate();
    expect(first.getState().mirror.cursors).toEqual({});
    await first.flush();
    expect(h.invoke.mock.calls[0]?.[1].body.cursors).toEqual({});
    expect(await AsyncStorage.getItem('waves.sync.caps')).toBe(SYNC_CAPS.join(','));
    // Recorded: the next launch keeps its cursors.
    h.disk.cursors = { 'g-goa': 9 };
    const second = new SyncEngine();
    await second.hydrate();
    expect(second.getState().mirror.cursors).toEqual({ 'g-goa': 9 });
  });

  it('does not call out while offline, and says it is offline', async () => {
    offline();

    const engine = new SyncEngine();
    await engine.flush();

    expect(h.invoke).not.toHaveBeenCalled();
    expect(engine.getState().status).toBe('offline');
    expect(groupIds(engine.getState().mirror)).toEqual([]);
  });

  it('still sends on a link Android could not validate (proxy, VPN, blocked probe URL)', async () => {
    // Connected, but the OS's own reachability probe failed: our host may well answer.
    h.net.mockResolvedValue({ isConnected: true, isInternetReachable: false });
    h.invoke.mockResolvedValue({ data: discoveryResponse(), error: null });

    const engine = new SyncEngine();
    await engine.flush();

    expect(h.invoke).toHaveBeenCalledTimes(1);
    expect(groupIds(engine.getState().mirror)).toEqual(['g-goa']);
  });
});

describe('runFlush once groups are already known', () => {
  it('waits for the E2EE drain before wiping sign-out state', async () => {
    const engine = new SyncEngine();
    let release!: () => void;
    engine.beforeE2eeWipe = () =>
      new Promise<void>((resolve) => {
        release = resolve;
      });
    h.disk.rows.set('groups:kept-until-drain', {
      table: 'groups',
      id: 'kept-until-drain',
      groupId: 'kept-until-drain',
      seq: 1,
      row: {},
    });
    const clearing = engine.clear();
    await vi.waitFor(() => expect(release).toBeTypeOf('function'));
    expect(h.disk.rows.has('groups:kept-until-drain')).toBe(true);
    release();
    await clearing;
    expect(h.disk.rows.has('groups:kept-until-drain')).toBe(false);
  });

  it('still pulls, carrying the cursors it has, so it is not a first-run special case', async () => {
    online();
    // A phone that already synced Goa once: the group and its cursor are on disk.
    h.disk.rows.set('groups:g-goa', {
      table: 'groups',
      id: 'g-goa',
      groupId: 'g-goa',
      seq: 1,
      row: {
        id: 'g-goa',
        name: 'Goa Trip',
        default_currency: 'INR',
        created_at: '2026-08-01T00:00:00.000Z',
        archived_at: null,
      },
    });
    h.disk.cursors = { 'g-goa': 2 };
    h.invoke.mockResolvedValue({
      data: { outcomes: [], changes: [], cursors: { 'g-goa': 2 }, serverTime: 't' },
      error: null,
    });

    const engine = new SyncEngine();
    await engine.flush();

    expect(h.invoke).toHaveBeenCalledTimes(1);
    const [, options] = h.invoke.mock.calls[0] as [string, { body: Record<string, unknown> }];
    expect(options.body.cursors).toEqual({ 'g-goa': 2 });
  });
});

describe('leaving a group forgets it locally', () => {
  it('drops the group from the mirror and disk so it never comes back', async () => {
    online();
    h.invoke.mockResolvedValue({ data: discoveryResponse(), error: null });

    const engine = new SyncEngine();
    await engine.flush();
    expect(groupIds(engine.getState().mirror)).toEqual(['g-goa']);

    await engine.forgetGroup('g-goa');

    // Gone from memory: the group row, its members, and its cursor.
    expect(groupIds(engine.getState().mirror)).toEqual([]);
    expect(engine.getState().mirror.tables.group_members['m-me']).toBeUndefined();
    expect(engine.getState().mirror.cursors['g-goa']).toBeUndefined();

    // And gone from disk, which is the whole point: leaving hides the group
    // server-side (RLS), so a pull can never again report it — only forgetting
    // it locally stops a relaunch from hydrating the stale group back onto Home.
    const relaunched = new SyncEngine();
    await relaunched.hydrate();
    expect(groupIds(relaunched.getState().mirror)).toEqual([]);
  });

  it('discards that group’s still-unsent edits but keeps other groups', async () => {
    online();
    h.invoke.mockResolvedValue({ data: discoveryResponse(), error: null });
    const engine = new SyncEngine();
    await engine.flush();

    // A second group on disk, and a queued edit for each — leaving g-goa must
    // take only its own unsent work with it.
    h.disk.rows.set('groups:g-two', {
      table: 'groups',
      id: 'g-two',
      groupId: 'g-two',
      seq: 1,
      row: {
        id: 'g-two',
        name: 'Flat',
        default_currency: 'INR',
        created_at: '2026-08-02T00:00:00.000Z',
        archived_at: null,
      },
    });
    h.disk.cursors['g-two'] = 1;
    const relaunched = new SyncEngine();
    await relaunched.hydrate();
    await relaunched.enqueue({
      clientMutationId: 'x-goa',
      kind: 'group.update' as never,
      groupId: 'g-goa',
      clientCreatedAt: '2026-08-09T00:00:00.000Z',
      payload: { name: 'renamed' },
    });
    await relaunched.enqueue({
      clientMutationId: 'x-two',
      kind: 'group.update' as never,
      groupId: 'g-two',
      clientCreatedAt: '2026-08-09T00:00:00.000Z',
      payload: { name: 'renamed too' },
    });

    await relaunched.forgetGroup('g-goa');

    expect(groupIds(relaunched.getState().mirror)).toEqual(['g-two']);
    expect(relaunched.getState().queue.map((m) => m.clientMutationId)).toEqual(['x-two']);

    // Persisted, not just in memory: a third launch hydrates only x-two, so the
    // departed group's unsent edit is gone from disk and never replays.
    const thirdLaunch = new SyncEngine();
    await thirdLaunch.hydrate();
    expect(thirdLaunch.getState().queue.map((m) => m.clientMutationId)).toEqual(['x-two']);
  });

  it('is not undone by a flush that was already in flight when it ran', async () => {
    online();
    // The group is on disk and known before the leave.
    h.disk.rows.set('groups:g-goa', {
      table: 'groups',
      id: 'g-goa',
      groupId: 'g-goa',
      seq: 1,
      row: {
        id: 'g-goa',
        name: 'Goa Trip',
        default_currency: 'INR',
        created_at: '2026-08-01T00:00:00.000Z',
        archived_at: null,
      },
    });
    h.disk.cursors = { 'g-goa': 2 };
    const engine = new SyncEngine();
    await engine.hydrate();
    expect(groupIds(engine.getState().mirror)).toEqual(['g-goa']);

    // A flush is in flight, its response held open — it still carries the
    // group's rows, the way a pull that raced the leave would.
    let land: (value: unknown) => void = () => {};
    h.invoke.mockReturnValueOnce(
      new Promise((resolve) => {
        land = resolve;
      }),
    );
    const flushing = engine.flush();

    // Leaving now: forgetGroup must wait for that flush rather than purge into
    // its teeth. Kick it off, then let the flush land carrying g-goa.
    const forgetting = engine.forgetGroup('g-goa');
    land({ data: discoveryResponse(), error: null });
    await Promise.all([flushing, forgetting]);

    // The late response did not resurrect it — in memory or on disk.
    expect(groupIds(engine.getState().mirror)).toEqual([]);
    const relaunched = new SyncEngine();
    await relaunched.hydrate();
    expect(groupIds(relaunched.getState().mirror)).toEqual([]);
  });
});

describe('removed by an admin', () => {
  it('drops a group the server no longer lists as ours', async () => {
    online();
    h.invoke.mockResolvedValueOnce({
      data: { ...discoveryResponse(), memberOf: ['g-goa'] },
      error: null,
    });
    const engine = new SyncEngine();
    await engine.flush();
    expect(groupIds(engine.getState().mirror)).toEqual(['g-goa']);

    // Removed: RLS hides the group, so the pull says nothing about it.
    h.invoke.mockResolvedValueOnce({
      data: {
        outcomes: [],
        changes: [],
        cursors: {},
        memberOf: [],
        serverTime: '2026-08-10T00:00:00.000Z',
      },
      error: null,
    });
    await engine.flush();

    expect(groupIds(engine.getState().mirror)).toEqual([]);
    const relaunched = new SyncEngine();
    await relaunched.hydrate();
    expect(groupIds(relaunched.getState().mirror)).toEqual([]);
  });

  it('keeps every group when an older server does not say', async () => {
    online();
    h.invoke.mockResolvedValue({ data: discoveryResponse(), error: null });
    const engine = new SyncEngine();
    await engine.flush();
    await engine.flush();
    expect(groupIds(engine.getState().mirror)).toEqual(['g-goa']);
  });
});

describe('two-step gated company', () => {
  it('keeps the group and its refused write, and reports the gate', async () => {
    online();
    h.invoke.mockResolvedValueOnce({
      data: { ...discoveryResponse(), memberOf: ['g-goa'] },
      error: null,
    });
    const engine = new SyncEngine();
    await engine.flush();

    await engine.enqueue({
      clientMutationId: 'gated-edit',
      kind: 'expense.create' as never,
      groupId: 'g-goa',
      clientCreatedAt: '2026-10-28T00:00:00.000Z',
      payload: {},
    });
    h.invoke.mockResolvedValueOnce({
      data: {
        outcomes: [
          {
            clientMutationId: 'gated-edit',
            status: 'rejected',
            code: 'TWO_STEP_REQUIRED',
            message: 'Verify two-step to keep working in Goa Trip',
          },
        ],
        changes: [],
        cursors: {},
        // Gated and (defensively) absent from memberOf: still not dropped.
        memberOf: [],
        twoStepRequired: ['g-goa'],
        serverTime: '2026-08-10T00:00:00.000Z',
      },
      error: null,
    });
    await engine.flush();

    const state = engine.getState();
    expect(state.twoStepRequired).toEqual(['g-goa']);
    expect(groupIds(state.mirror, state.queue)).toEqual(['g-goa']);
    expect(state.queue.map((item) => item.clientMutationId)).toEqual(['gated-edit']);
    // Quiet retry, not a red refusal.
    expect(state.rejected).toEqual([]);
  });

  it('never names a gated group as gone', () => {
    const mirror = {
      cursors: {},
      tables: { groups: { 'g-a': { id: 'g-a' }, 'g-b': { id: 'g-b' } } },
    } as unknown as MirrorState;
    expect(groupsNoLongerMine(mirror, [], ['g-a'], ['g-b'])).toEqual([]);
  });
});

describe('groupsNoLongerMine', () => {
  const mirror = {
    cursors: {},
    tables: { groups: { 'g-a': { id: 'g-a' }, 'g-b': { id: 'g-b' } } },
  } as unknown as MirrorState;

  it('is nothing without a membership list', () => {
    expect(groupsNoLongerMine(mirror, [], undefined)).toEqual([]);
  });

  it('names groups missing from the list, but never one with queued work', () => {
    expect(groupsNoLongerMine(mirror, [], ['g-a'])).toEqual(['g-b']);
    const queued = [{ groupId: 'g-b' }] as unknown as QueuedMutation[];
    expect(groupsNoLongerMine(mirror, queued, ['g-a'])).toEqual([]);
  });

  it('drops a removed group despite queued work once the server has seen it (a removed vendor)', () => {
    const seen = { ...mirror, cursors: { 'g-b': 7 } } as unknown as MirrorState;
    const queued = [{ groupId: 'g-b' }] as unknown as QueuedMutation[];
    expect(groupsNoLongerMine(seen, queued, ['g-a'])).toEqual(['g-b']);
  });
});

describe('network gates and failure handling', () => {
  it('holds the queue on a metered connection the user has not allowed', async () => {
    h.syncPreference.mockResolvedValue('wifi');
    h.net.mockResolvedValue({ isInternetReachable: true, type: 'cellular' });
    const engine = new SyncEngine();

    await engine.enqueue({
      clientMutationId: 'metered-edit',
      kind: 'group.update' as never,
      groupId: 'g-goa',
      clientCreatedAt: '2026-08-09T00:00:00.000Z',
      payload: { name: 'No mobile data' },
    });
    await engine.flush();

    expect(h.invoke).not.toHaveBeenCalled();
    expect(engine.getState().status).toBe('metered');
    expect(engine.getState().queue.map((m) => m.clientMutationId)).toEqual(['metered-edit']);
    expect(h.disk.queue.map((m) => m.clientMutationId)).toEqual(['metered-edit']);
  });

  it('marks the queued batch failed and keeps that reason durable when sync errors', async () => {
    online();
    h.invoke.mockResolvedValue({
      data: null,
      error: { context: { json: async () => ({ code: 'BAD_GATEWAY', message: 'Try later' }) } },
    });
    const engine = new SyncEngine();

    await engine.enqueue({
      clientMutationId: 'will-fail',
      kind: 'group.update' as never,
      groupId: 'g-goa',
      clientCreatedAt: '2026-08-09T00:00:00.000Z',
      payload: { name: 'fail' },
    });
    await engine.flush();

    expect(engine.getState().status).toBe('error');
    expect(engine.getState().lastError).toBe('BAD_GATEWAY: Try later');
    expect(engine.getState().queue[0]?.attempts).toBeGreaterThan(0);
    expect(engine.getState().queue[0]?.lastError).toBe('BAD_GATEWAY: Try later');
    expect(h.disk.queue[0]?.lastError).toBe('BAD_GATEWAY: Try later');
  });
});

describe('background poll performance', () => {
  it('keeps mirror and queue references stable when a poll applies no changes', async () => {
    online();
    h.disk.rows.set('groups:g-goa', {
      table: 'groups',
      id: 'g-goa',
      groupId: 'g-goa',
      seq: 1,
      row: {
        id: 'g-goa',
        name: 'Goa Trip',
        default_currency: 'INR',
        created_at: '2026-08-01T00:00:00.000Z',
        archived_at: null,
      },
    });
    h.disk.cursors = { 'g-goa': 2 };
    h.invoke.mockResolvedValue({
      data: { outcomes: [], changes: [], cursors: { 'g-goa': 2 }, serverTime: 'poll' },
      error: null,
    });
    const engine = new SyncEngine();
    await engine.hydrate();
    const before = engine.getState();

    await engine.flush();

    expect(engine.getState().mirror).toBe(before.mirror);
    expect(engine.getState().queue).toBe(before.queue);
    expect(engine.getState().lastSyncedAt).toBe('poll');
  });

  it('schedules an immediate follow-up pull when the server says more rows are waiting', async () => {
    vi.useFakeTimers();
    try {
      online();
      h.invoke
        .mockResolvedValueOnce({ data: { ...discoveryResponse(), hasMore: true }, error: null })
        .mockResolvedValue({
          data: { outcomes: [], changes: [], cursors: { 'g-goa': 2 }, serverTime: 'drained' },
          error: null,
        });
      const engine = new SyncEngine();

      await engine.flush();
      expect(h.invoke).toHaveBeenCalledTimes(1);

      await vi.runOnlyPendingTimersAsync();
      expect(h.invoke).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not spin forever when hasMore arrives without cursor or row progress', async () => {
    vi.useFakeTimers();
    try {
      online();
      h.disk.cursors = { 'g-goa': 2 };
      h.invoke.mockResolvedValue({
        data: {
          outcomes: [],
          changes: [],
          cursors: { 'g-goa': 2 },
          serverTime: 'stalled-page',
          hasMore: true,
        },
        error: null,
      });
      const engine = new SyncEngine();
      await engine.hydrate();

      await engine.flush();
      await vi.runOnlyPendingTimersAsync();

      expect(h.invoke).toHaveBeenCalledTimes(1);
      expect(engine.getState().lastSyncedAt).toBe('stalled-page');
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not schedule another immediate pull for a nonempty stale hasMore page', async () => {
    vi.useFakeTimers();
    try {
      online();
      h.disk.cursors = { 'g-goa': 2 };
      h.disk.rows.set('groups:g-goa', {
        table: 'groups',
        id: 'g-goa',
        groupId: 'g-goa',
        seq: 2,
        row: {
          id: 'g-goa',
          name: 'New durable name',
          default_currency: 'INR',
          created_at: '2026-08-01T00:00:00.000Z',
          archived_at: null,
        },
      });
      h.invoke.mockResolvedValue({
        data: {
          outcomes: [],
          changes: [
            {
              table: 'groups',
              groupId: 'g-goa',
              seq: 1,
              row: {
                id: 'g-goa',
                name: 'Stale server replay',
                default_currency: 'INR',
                created_at: '2026-08-01T00:00:00.000Z',
                archived_at: null,
              },
            },
          ],
          cursors: { 'g-goa': 2 },
          serverTime: 'stale-row-page',
          hasMore: true,
        },
        error: null,
      });
      const engine = new SyncEngine();
      await engine.hydrate();
      const before = engine.getState().mirror;

      await engine.flush();
      await vi.runOnlyPendingTimersAsync();

      expect(h.invoke).toHaveBeenCalledTimes(1);
      expect(engine.getState().mirror).toBe(before);
      expect(groupIds(engine.getState().mirror)).toEqual(['g-goa']);
      expect(engine.getState().mirror.tables.groups['g-goa']).toMatchObject({
        name: 'New durable name',
      });
      expect(engine.getState().lastSyncedAt).toBe('stale-row-page');

      const relaunched = new SyncEngine();
      await relaunched.hydrate();
      expect(relaunched.getState().mirror.tables.groups['g-goa']).toMatchObject({
        name: 'New durable name',
      });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('queue and draft controls', () => {
  it('retry clears a rejected banner after the server removed that mutation from the queue', async () => {
    online();
    h.invoke.mockResolvedValue({
      data: {
        outcomes: [
          {
            clientMutationId: 'bad-edit',
            status: 'rejected',
            code: 'VALIDATION_FAILED',
            message: 'Nope',
          },
        ],
        changes: [],
        cursors: {},
        serverTime: 'reject',
      },
      error: null,
    });
    const engine = new SyncEngine();
    await engine.enqueue({
      clientMutationId: 'bad-edit',
      kind: 'group.update' as never,
      groupId: 'g-goa',
      clientCreatedAt: '2026-08-09T00:00:00.000Z',
      payload: { name: '' },
    });
    await engine.flush();
    // The refusal stays in the queue — that is what keeps whatever it made on
    // screen — and is reported through `rejected` rather than removed.
    expect(engine.getState().queue.map((item) => item.clientMutationId)).toEqual(['bad-edit']);
    expect(engine.getState().queue[0]?.rejection?.message).toBe('Nope');
    expect(engine.getState().rejected.map((item) => item.clientMutationId)).toEqual(['bad-edit']);

    // The server takes it on the retry, so nothing is left refused.
    h.invoke.mockResolvedValue({
      data: {
        outcomes: [{ clientMutationId: 'bad-edit', status: 'applied' }],
        changes: [],
        cursors: {},
        serverTime: 'accepted',
      },
      error: null,
    });
    await engine.retry('bad-edit');
    expect(engine.getState().rejected).toEqual([]);
    await engine.flush();
    expect(engine.getState().queue).toEqual([]);
    expect(h.disk.queue).toEqual([]);
  });

  it('keeps a refused group.create so the group does not vanish', async () => {
    online();
    h.invoke.mockResolvedValue({
      data: {
        outcomes: [
          {
            clientMutationId: 'made-a-group',
            status: 'rejected',
            code: 'VALIDATION_FAILED',
            message: 'Nope',
          },
        ],
        changes: [],
        cursors: {},
        serverTime: 'reject',
      },
      error: null,
    });
    const engine = new SyncEngine();
    await engine.enqueue({
      clientMutationId: 'made-a-group',
      kind: 'group.create' as never,
      groupId: 'g-new',
      clientCreatedAt: '2026-09-06T00:00:00.000Z',
      payload: { name: null, type: 'trip', currency: 'INR' },
    });
    await engine.flush();

    // The whole point: the group is still on the phone. Every local read is the
    // mirror with the queue over it, so dropping this envelope would delete the
    // group somebody just made and leave "Group not found" behind it.
    const held = engine.getState().queue;
    expect(held.map((item) => item.groupId)).toEqual(['g-new']);
    expect(held[0]?.rejection?.code).toBe('VALIDATION_FAILED');
    expect(h.disk.queue).toHaveLength(1);

    // It only leaves when a person says so.
    await engine.discard('made-a-group');
    expect(engine.getState().queue).toEqual([]);
    expect(engine.getState().rejected).toEqual([]);
  });

  it('deletes a refused company create on this phone: the create, its queued work, nothing else', async () => {
    online();
    h.invoke.mockResolvedValue({
      data: {
        outcomes: [
          {
            clientMutationId: 'made-a-company',
            status: 'rejected',
            code: 'COMPANY_SLOT_REQUIRED',
            message: 'COMPANY_SLOT_REQUIRED',
          },
        ],
        changes: [],
        cursors: {},
        serverTime: 'reject',
      },
      error: null,
    });
    const engine = new SyncEngine();
    await engine.enqueue({
      clientMutationId: 'made-a-company',
      kind: 'group.create' as never,
      groupId: 'g-co',
      clientCreatedAt: '2026-12-08T00:00:00.000Z',
      payload: { name: 'Infyy', type: 'company', currency: 'INR' },
    });
    await engine.flush();
    await engine.enqueue({
      clientMutationId: 'rename-it',
      kind: 'group.update' as never,
      groupId: 'g-co',
      clientCreatedAt: '2026-12-08T00:01:00.000Z',
      payload: { name: 'Infyy Ltd' },
    });
    await engine.enqueue({
      clientMutationId: 'elsewhere',
      kind: 'group.update' as never,
      groupId: 'g-other',
      clientCreatedAt: '2026-12-08T00:02:00.000Z',
      payload: { name: 'Flat' },
    });
    await engine.flush();
    expect(await engine.isGroupUnsynced('g-co')).toBe(true);
    expect(engine.getState().rejected.map((item) => item.groupId)).toEqual(['g-co']);

    await expect(engine.forgetUnsyncedGroup('g-co')).resolves.toBe(true);

    expect(engine.getState().queue.map((item) => item.clientMutationId)).toEqual(['elsewhere']);
    expect(engine.getState().rejected).toEqual([]);
    expect(h.disk.queue.map((item) => item.clientMutationId)).toEqual(['elsewhere']);
    expect(groupIds(engine.getState().mirror, engine.getState().queue)).not.toContain('g-co');
  });

  it('leaves a group the server has alone: that delete is the server’s', async () => {
    online();
    h.invoke.mockResolvedValue({ data: discoveryResponse(), error: null });
    const engine = new SyncEngine();
    await engine.flush();

    expect(await engine.isGroupUnsynced('g-goa')).toBe(false);
    await expect(engine.forgetUnsyncedGroup('g-goa')).resolves.toBe(false);
    expect(groupIds(engine.getState().mirror)).toEqual(['g-goa']);
  });

  it('sends what a discarded mutation was blocking, without waiting for the poll', async () => {
    online();
    h.invoke.mockResolvedValue({
      data: {
        outcomes: [
          {
            clientMutationId: 'blocker',
            status: 'rejected',
            code: 'VALIDATION_FAILED',
            message: 'Nope',
          },
        ],
        changes: [],
        cursors: {},
        serverTime: 'reject',
      },
      error: null,
    });
    const engine = new SyncEngine();
    await engine.enqueue({
      clientMutationId: 'blocker',
      kind: 'group.create' as never,
      groupId: 'g-new',
      clientCreatedAt: '2026-09-06T00:00:00.000Z',
      payload: { name: null, type: 'trip', currency: 'INR' },
    });
    await engine.enqueue({
      clientMutationId: 'behind-it',
      kind: 'expense.create' as never,
      groupId: 'g-new',
      clientCreatedAt: '2026-09-06T00:00:01.000Z',
      payload: {},
    });
    await engine.flush();
    const callsBefore = h.invoke.mock.calls.length;

    // Discarding the blocker makes what was queued behind it sendable — so it
    // has to be sent, not left to wait out the 30-second poll.
    await engine.discard('blocker');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(h.invoke.mock.calls.length).toBeGreaterThan(callsBefore);
  });

  it('discard removes a still-queued failed mutation from memory and disk', async () => {
    online();
    h.invoke.mockResolvedValue({ data: null, error: new Error('network down') });
    const engine = new SyncEngine();
    await engine.enqueue({
      clientMutationId: 'queued-edit',
      kind: 'group.update' as never,
      groupId: 'g-goa',
      clientCreatedAt: '2026-08-09T00:00:00.000Z',
      payload: { name: 'retry later' },
    });
    await engine.flush();
    expect(engine.getState().queue.map((item) => item.clientMutationId)).toEqual(['queued-edit']);

    await engine.discard('queued-edit');
    expect(engine.getState().queue).toEqual([]);
    expect(h.disk.queue).toEqual([]);
  });

  it('replaces repeated rejection banners for the same mutation id', async () => {
    online();
    h.invoke.mockResolvedValueOnce({
      data: {
        outcomes: [
          {
            clientMutationId: 'bad-edit',
            status: 'rejected',
            code: 'VALIDATION_FAILED',
            message: 'First reason',
          },
        ],
        changes: [],
        cursors: {},
        serverTime: 'first',
      },
      error: null,
    });
    const engine = new SyncEngine();
    await engine.enqueue({
      clientMutationId: 'bad-edit',
      kind: 'group.update' as never,
      groupId: 'g-goa',
      clientCreatedAt: '2026-08-09T00:00:00.000Z',
      payload: { name: '' },
    });
    await engine.flush();
    expect(engine.getState().rejected.map((item) => item.message)).toEqual(['First reason']);

    h.invoke.mockResolvedValueOnce({
      data: {
        outcomes: [
          {
            clientMutationId: 'bad-edit',
            status: 'rejected',
            code: 'VALIDATION_FAILED',
            message: 'Second reason',
          },
        ],
        changes: [],
        cursors: {},
        serverTime: 'second',
      },
      error: null,
    });
    await engine.enqueue({
      clientMutationId: 'bad-edit',
      kind: 'group.update' as never,
      groupId: 'g-goa',
      clientCreatedAt: '2026-08-09T00:00:01.000Z',
      payload: { name: '' },
    });
    await engine.flush();

    expect(engine.getState().rejected.map((item) => item.message)).toEqual(['Second reason']);
  });

  it('delegates draft saves, reads, listing and clearing to the local store', async () => {
    const engine = new SyncEngine();

    await engine.saveDraft('expense:new', { amount: 123 });
    await expect(engine.readDraft('expense:new')).resolves.toBeNull();
    await expect(engine.listDrafts()).resolves.toEqual([]);
    await expect(engine.clearDraft('expense:new')).resolves.toBeUndefined();
  });
});

/**
 * Two launches of the app across a session that ended on its own, reading the
 * same "disk" — the shape that proves the queue really survived rather than
 * merely staying in memory until the process died.
 */
describe('a session that ended without anybody asking', () => {
  const ANA = 'ana-0000-0000-0000-000000000001';
  const BEN = 'ben-0000-0000-0000-000000000002';

  const unsentExpense = (id: string) => ({
    clientMutationId: id,
    kind: 'expense.create' as never,
    groupId: 'g-goa',
    clientCreatedAt: '2026-08-09T00:00:00.000Z',
    payload: { amount: '450' },
  });

  it('leaves the unsent expense on disk, and takes the ledger it can re-fetch', async () => {
    offline();
    const engine = new SyncEngine();
    h.disk.rows.set('groups:g-goa', {
      table: 'groups',
      id: 'g-goa',
      groupId: 'g-goa',
      seq: 1,
      row: { id: 'g-goa' },
    });
    h.disk.cursors = { 'g-goa': 1 };
    await engine.enqueue(unsentExpense('dead-zone-dinner'));

    await engine.retainUnsent(ANA);

    // On disk: the one thing the server has never seen is still there.
    expect(h.disk.queue.map((item) => item.clientMutationId)).toEqual(['dead-zone-dinner']);
    expect([...h.disk.rows.keys()]).toEqual([]);
    expect(h.disk.cursors).toEqual({});
    // In memory it looks like a signed-out app, because that is what is about to
    // be rendered — a pending count belonging to nobody must not be on screen.
    expect(engine.getState().queue).toEqual([]);
  });

  it('drains that expense when the same person signs back in', async () => {
    offline();
    const first = new SyncEngine();
    await first.enqueue(unsentExpense('dead-zone-dinner'));
    await first.retainUnsent(ANA);

    // The next launch: same phone, same account, and the hold is theirs.
    const hold = await first.retainedWork();
    expect(hold?.ownerId).toBe(ANA);

    const next = new SyncEngine();
    await next.adoptRetained();
    await next.hydrate();
    expect(next.getState().queue.map((item) => item.clientMutationId)).toEqual([
      'dead-zone-dinner',
    ]);

    online();
    h.invoke.mockResolvedValue({
      data: {
        outcomes: [{ clientMutationId: 'dead-zone-dinner', status: 'applied' }],
        changes: [],
        cursors: { 'g-goa': 3 },
        serverTime: '2026-08-09T09:27:00.000Z',
      },
      error: null,
    });
    await next.flush();

    // Sent, acknowledged, and gone from the queue: the expense reached the
    // ledger it was written for rather than being deleted on the way.
    expect(h.invoke).toHaveBeenCalled();
    expect(next.getState().queue).toEqual([]);
    expect(h.disk.queue).toEqual([]);
    expect(await next.retainedWork()).toBeNull();
  });

  it('hands somebody else nothing, however the hold got there', async () => {
    offline();
    const engine = new SyncEngine();
    await engine.enqueue(unsentExpense('anas-dinner'));
    await engine.retainUnsent(ANA);

    // Ben signing in on Ana's phone. `SyncProvider` asks `retentionVerdict`
    // before it hydrates, and a mismatch means the wipe runs first — so what
    // Ben's session can ever see is what `clear` leaves, which is nothing.
    const bensLaunch = new SyncEngine();
    const hold = await bensLaunch.retainedWork();
    expect(hold?.ownerId).toBe(ANA);
    expect(hold?.ownerId).not.toBe(BEN);

    await bensLaunch.clear();
    await bensLaunch.hydrate();

    expect(bensLaunch.getState().queue).toEqual([]);
    expect(h.disk.queue).toEqual([]);
    expect(await bensLaunch.retainedWork()).toBeNull();

    // And nothing of Ana's is sent under Ben's session.
    online();
    h.invoke.mockResolvedValue({
      data: { outcomes: [], changes: [], cursors: {}, serverTime: 'now' },
      error: null,
    });
    await bensLaunch.flush();
    const sent = h.invoke.mock.calls.flatMap(
      (call) =>
        ((call[1] as { body?: { mutations?: { clientMutationId: string }[] } })?.body?.mutations ??
          []) as { clientMutationId: string }[],
    );
    expect(sent).toEqual([]);
  });
});

describe('a quiet poll leaves the disk alone', () => {
  type Writes = {
    writeCursors: (cursors: Record<string, number>) => Promise<void>;
    writeQueue: (queue: readonly QueuedMutation[]) => Promise<void>;
  };
  const storeOf = (engine: InstanceType<typeof SyncEngine>) =>
    (engine as unknown as { store: Writes }).store;

  const quiet = { outcomes: [], changes: [], cursors: { 'g-goa': 2 }, serverTime: 'quiet' };

  it('skips rewriting cursors and queue when neither moved', async () => {
    online();
    h.invoke
      .mockResolvedValueOnce({ data: discoveryResponse(), error: null })
      .mockResolvedValue({ data: quiet, error: null });
    const engine = new SyncEngine();
    await engine.flush();
    expect(h.disk.cursors).toEqual({ 'g-goa': 2 });

    const store = storeOf(engine);
    const cursorWrites = vi.spyOn(store, 'writeCursors');
    const queueWrites = vi.spyOn(store, 'writeQueue');
    const rejectedBefore = engine.getState().rejected;

    await engine.flush();
    await engine.flush();

    expect(cursorWrites).not.toHaveBeenCalled();
    expect(queueWrites).not.toHaveBeenCalled();
    expect(engine.getState().rejected).toBe(rejectedBefore);
    expect(engine.getState().lastSyncedAt).toBe('quiet');
  });

  it('still writes the cursors the moment they move', async () => {
    online();
    h.invoke
      .mockResolvedValueOnce({ data: discoveryResponse(), error: null })
      .mockResolvedValue({ data: { ...quiet, cursors: { 'g-goa': 7 } }, error: null });
    const engine = new SyncEngine();
    await engine.flush();

    const cursorWrites = vi.spyOn(storeOf(engine), 'writeCursors');
    await engine.flush();

    expect(cursorWrites).toHaveBeenCalledTimes(1);
    expect(h.disk.cursors).toEqual({ 'g-goa': 7 });
  });

  it('still writes the queue when a flush drains it', async () => {
    online();
    h.invoke.mockResolvedValue({ data: discoveryResponse(), error: null });
    const engine = new SyncEngine();
    await engine.hydrate();
    // Offline for the enqueue, so its own flush does not send it yet.
    offline();
    await engine.enqueue({
      clientMutationId: 'm-1',
      kind: 'expense.create' as never,
      groupId: 'g-goa',
      clientCreatedAt: '2026-08-09T09:00:00.000Z',
      payload: {},
    });
    await engine.flush();
    expect(h.disk.queue.map((m) => m.clientMutationId)).toEqual(['m-1']);

    online();
    h.invoke.mockResolvedValue({
      data: { ...quiet, outcomes: [{ clientMutationId: 'm-1', status: 'applied' }] },
      error: null,
    });
    await engine.flush();

    expect(engine.getState().queue).toEqual([]);
    expect(h.disk.queue).toEqual([]);
  });

  it('rewrites after a failed write instead of trusting it landed', async () => {
    online();
    h.invoke
      .mockResolvedValueOnce({ data: discoveryResponse(), error: null })
      .mockResolvedValue({ data: { ...quiet, cursors: { 'g-goa': 9 } }, error: null });
    const engine = new SyncEngine();
    await engine.flush();

    const store = storeOf(engine);
    const real = store.writeCursors.bind(store);
    const cursorWrites = vi
      .spyOn(store, 'writeCursors')
      .mockRejectedValueOnce(new Error('disk full'))
      .mockImplementation(real);

    await engine.flush(); // moves to 9, the write fails
    expect(h.disk.cursors).toEqual({ 'g-goa': 2 });
    await engine.flush(); // quiet at 9 — but the disk never got it
    expect(cursorWrites).toHaveBeenCalledTimes(2);
    expect(h.disk.cursors).toEqual({ 'g-goa': 9 });
  });
});

describe('the poll sleeps while the app is in the background', () => {
  it('pauses and resumes the 5-minute timer', async () => {
    vi.useFakeTimers();
    try {
      online();
      h.invoke.mockResolvedValue({ data: discoveryResponse(), error: null });
      const engine = new SyncEngine();
      await engine.hydrate();

      engine.start();
      expect(engine.isPolling()).toBe(true);
      await vi.advanceTimersByTimeAsync(5 * 60_000);
      expect(h.invoke).toHaveBeenCalledTimes(1);

      engine.pause();
      expect(engine.isPolling()).toBe(false);
      await vi.advanceTimersByTimeAsync(20 * 60_000);
      expect(h.invoke).toHaveBeenCalledTimes(1);

      engine.resume();
      expect(engine.isPolling()).toBe(true);
      await vi.advanceTimersByTimeAsync(5 * 60_000);
      expect(h.invoke).toHaveBeenCalledTimes(2);
      engine.stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not start a poll on resume that no session asked for', () => {
    const engine = new SyncEngine();
    engine.resume();
    expect(engine.isPolling()).toBe(false);

    engine.start();
    engine.stop();
    engine.resume();
    expect(engine.isPolling()).toBe(false);
  });

  it('holds a poll started while backgrounded until the app returns', () => {
    const engine = new SyncEngine();
    engine.pause();
    engine.start();
    expect(engine.isPolling()).toBe(false);
    engine.resume();
    expect(engine.isPolling()).toBe(true);
    engine.stop();
    expect(engine.isPolling()).toBe(false);
  });
});

// ─────────────────────────────────────────── bare-phone auto-heal ──
// A member added with a local number ("9535621101") and no country code is
// refused by the server on purpose. The engine reads that number in the group's
// own region and re-queues the add once, under a derived `:healed` id — and
// must never keep re-healing a number that is still refused.

describe('healing a refused add-member with a bare local phone', () => {
  const GHOST = 'add-ravi';

  /** The group as the mirror holds it, carrying the region to read numbers in. */
  function seedGroup(countryCode: string | null) {
    h.disk.rows.set('groups:g-goa', {
      table: 'groups',
      id: 'g-goa',
      groupId: 'g-goa',
      seq: 1,
      row: { id: 'g-goa', name: 'Goa Trip', default_currency: 'INR', country_code: countryCode },
    });
  }

  function rejected(clientMutationId: string, code: string) {
    return {
      data: {
        outcomes: [{ clientMutationId, status: 'rejected', code, message: 'Add a country code' }],
        changes: [],
        cursors: {},
        serverTime: 'reject',
      },
      error: null,
    };
  }

  type SentMutation = { clientMutationId: string; payload: { phone?: string } };
  const sent = (): SentMutation[] =>
    h.invoke.mock.calls.flatMap(
      ([, options]) => (options as { body: { mutations: SentMutation[] } }).body.mutations,
    );

  /** Let the follow-up flush the heal schedules on a 0ms timer run, then settle it. */
  const settle = async (engine: InstanceType<typeof SyncEngine>) => {
    await new Promise((resolve) => setTimeout(resolve, 10));
    await engine.flush();
  };

  const addGhost = (engine: InstanceType<typeof SyncEngine>) =>
    engine.enqueue({
      clientMutationId: GHOST,
      kind: 'member.add_ghost' as never,
      groupId: 'g-goa',
      clientCreatedAt: '2026-09-01T00:00:00.000Z',
      payload: { memberId: 'm-ravi', name: 'Ravi', phone: '9535621101' },
    });

  it('re-queues exactly one :healed add with an E.164 phone, and drops the original', async () => {
    online();
    seedGroup('IN');
    // Given the server refuses the bare number once…
    h.invoke.mockResolvedValueOnce(rejected(GHOST, 'PHONE_NEEDS_COUNTRY_CODE'));
    // …and any later round is a quiet pull.
    h.invoke.mockResolvedValue({
      data: { outcomes: [], changes: [], cursors: {}, serverTime: 'later' },
      error: null,
    });
    const engine = new SyncEngine();
    await engine.hydrate();

    // When flush runs.
    await addGhost(engine);
    await engine.flush();

    // Then the queue holds the healed copy only — never the marked original,
    // which would block the group forever from in front of it.
    const queue = engine.getState().queue;
    expect(queue.map((item) => item.clientMutationId)).toEqual([`${GHOST}:healed`]);
    expect((queue[0]?.payload as { phone: string }).phone).toBe('+919535621101');
    expect((queue[0]?.payload as { memberId: string }).memberId).toBe('m-ravi');
    expect(queue[0]?.rejection ?? null).toBeNull();
    expect(engine.getState().rejected).toEqual([]);
    // And it is on disk, so a force-kill keeps the correction.
    expect(h.disk.queue.map((item) => item.clientMutationId)).toEqual([`${GHOST}:healed`]);

    // The outbound copy of the bare number was already read in the group's
    // region (healGhostPhonePayload) — the stored original was not rewritten.
    expect(sent()[0]).toMatchObject({
      clientMutationId: GHOST,
      payload: { phone: '+919535621101' },
    });

    // Drain the follow-up send the heal scheduled, so its timer cannot fire
    // into the next test's mocks.
    await settle(engine);
  });

  it('does not heal a second time when the healed add is refused too', async () => {
    online();
    seedGroup('IN');
    h.invoke.mockResolvedValueOnce(rejected(GHOST, 'PHONE_NEEDS_COUNTRY_CODE'));
    // The healed copy is refused as well — a number that is simply not valid.
    h.invoke.mockResolvedValue(rejected(`${GHOST}:healed`, 'PHONE_NOT_VALID'));
    const engine = new SyncEngine();
    await engine.hydrate();

    await addGhost(engine);
    await engine.flush();
    await settle(engine);

    // No `:healed:healed`, no loop: the refusal stays put and is shown instead.
    const ids = engine.getState().queue.map((item) => item.clientMutationId);
    expect(ids).toEqual([`${GHOST}:healed`]);
    expect(engine.getState().queue[0]?.rejection?.code).toBe('PHONE_NOT_VALID');
    expect(engine.getState().rejected.map((item) => item.clientMutationId)).toEqual([
      `${GHOST}:healed`,
    ]);
    expect(sent().some((m) => m.clientMutationId.endsWith(':healed:healed'))).toBe(false);
    // One send of the original, one of the healed copy — and nothing after.
    expect(sent().filter((m) => m.clientMutationId === `${GHOST}:healed`)).toHaveLength(1);
  });

  it('leaves the refusal for a person when the group has no region to read it in', async () => {
    online();
    seedGroup(null);
    h.invoke.mockResolvedValue(rejected(GHOST, 'PHONE_NEEDS_COUNTRY_CODE'));
    const engine = new SyncEngine();
    await engine.hydrate();

    await addGhost(engine);
    await engine.flush();

    // No blind +91: the bare number went out as typed and comes back refused.
    expect(sent()[0]?.payload.phone).toBe('9535621101');
    const queue = engine.getState().queue;
    expect(queue.map((item) => item.clientMutationId)).toEqual([GHOST]);
    expect(queue[0]?.rejection?.code).toBe('PHONE_NEEDS_COUNTRY_CODE');
  });
});

// ────────────────────────────────────────────── flush error paths ──

describe('a flush that fails twice over', () => {
  const edit = {
    clientMutationId: 'edit-1',
    kind: 'group.update' as never,
    groupId: 'g-goa',
    clientCreatedAt: '2026-09-01T00:00:00.000Z',
    payload: { name: 'Goa' },
  };

  it('keeps the transport error, not the disk error, when recording the failure also fails', async () => {
    // Queue it while offline, so nothing is sent yet.
    offline();
    const engine = new SyncEngine();
    await engine.enqueue(edit);
    await engine.flush();
    expect(h.disk.queue[0]?.attempts).toBe(0);

    // Given the transport throws and writing the queue back rejects too.
    online();
    h.invoke.mockRejectedValue(new Error('socket hang up'));
    h.faults.writeQueue = new Error('disk full');

    // When flush runs, it still resolves — nobody awaits a background flush.
    await expect(engine.flush()).resolves.toBeUndefined();

    // Then the banner carries the reason the sync failed…
    const state = engine.getState();
    expect(state.status).toBe('error');
    expect(state.lastError).toBe('socket hang up');
    // …the attempt is counted in memory (the next flush writes it down)…
    expect(state.queue[0]?.attempts).toBe(1);
    expect(state.queue[0]?.lastError).toBe('socket hang up');
    // …the disk still has the old copy, and the write failure was reported.
    expect(h.disk.queue[0]?.attempts).toBe(0);
    expect(h.report).toHaveBeenCalledWith(h.faults.writeQueue, 'sync.markFailed');
  });

  it('turns a hydration failure into an error status instead of an unhandled rejection', async () => {
    online();
    h.faults.readRows = new Error('database is locked');
    const engine = new SyncEngine();

    await expect(engine.flush()).resolves.toBeUndefined();

    expect(engine.getState().status).toBe('error');
    expect(engine.getState().lastError).toBe('database is locked');
    expect(h.invoke).not.toHaveBeenCalled();
    expect(h.report).toHaveBeenCalledWith(h.faults.readRows, 'sync.flush');
  });
});

describe('a mutation queued while a sync is writing to disk', () => {
  it('is kept, in memory and on disk, when the sync finishes', async () => {
    online();
    h.invoke.mockResolvedValue({ data: discoveryResponse(), error: null });
    const engine = new SyncEngine();
    const late = {
      clientMutationId: 'late-1',
      kind: 'group.update' as never,
      groupId: 'g-goa',
      clientCreatedAt: '2026-09-01T00:00:00.000Z',
      payload: { name: 'Goa' },
    };

    // Given an expense is saved while the flush is part-way through persisting
    // what the server sent back…
    h.duringPutRows = () => engine.enqueue(late);
    await engine.flush();

    // …then it survives the flush setting its own queue afterwards.
    expect(engine.getState().queue.map((m) => m.clientMutationId)).toContain('late-1');
    expect(h.disk.queue.map((m) => m.clientMutationId)).toContain('late-1');
  });
});

describe('refusals nobody should see', () => {
  const groupRows = (type: string) => ({
    outcomes: [],
    changes: [
      {
        table: 'groups',
        groupId: 'g-co',
        seq: 1,
        row: { id: 'g-co', name: 'Waves', type, default_currency: 'INR', archived_at: null },
      },
    ],
    cursors: { 'g-co': 1 },
    serverTime: 't0',
  });
  const refusal = (clientMutationId: string, code: string) => ({
    outcomes: [{ clientMutationId, status: 'rejected', code, message: `${code}: x` }],
    changes: [],
    cursors: {},
    serverTime: 't1',
  });

  it("turns an expense a company group refuses into its author's company expense", async () => {
    online();
    const engine = new SyncEngine();
    h.invoke.mockResolvedValueOnce({ data: groupRows('company'), error: null });
    await engine.flush();

    h.invoke.mockResolvedValue({ data: refusal('exp-1', 'COMPANY_GROUP'), error: null });
    await engine.enqueue({
      clientMutationId: 'exp-1',
      kind: 'expense.create' as never,
      groupId: 'g-co',
      clientCreatedAt: '2026-10-28T00:00:00.000Z',
      payload: {
        expenseId: 'e-1',
        description: 'Diesel',
        expenseDate: '2026-10-28',
        currency: 'INR',
        amount: '50000',
        payers: { 'm-me': '50000' },
        participants: ['m-me'],
      },
    });
    await engine.flush();

    expect(engine.getState().rejected).toEqual([]);
    const kinds = engine.getState().queue.map((item) => [item.clientMutationId, item.kind]);
    expect(kinds).toEqual([['exp-1:company', 'company_entry.create']]);
  });

  it('retries a rate limit later without ever surfacing it', async () => {
    online();
    h.invoke.mockResolvedValue({ data: refusal('m-1', 'RATE_LIMITED'), error: null });
    const engine = new SyncEngine();
    await engine.enqueue({
      clientMutationId: 'm-1',
      kind: 'group.update' as never,
      groupId: 'g-goa',
      clientCreatedAt: '2026-10-28T00:00:00.000Z',
      payload: { name: 'x' },
    });
    await engine.flush();

    expect(engine.getState().rejected).toEqual([]);
    const held = engine.getState().queue[0];
    expect(held?.rejection).toBeNull();
    expect(held?.attempts).toBe(0);
    expect(held?.nextAttemptAt).toBeGreaterThan(Date.now());
  });
});

describe('attendance taps', () => {
  it('go to the server as one request after a short pause, not one per tap', async () => {
    online();
    h.invoke.mockResolvedValue({ data: discoveryResponse(), error: null });
    vi.useFakeTimers();
    try {
      const engine = new SyncEngine();
      await engine.hydrate();
      for (const memberId of ['m1', 'm2', 'm3'])
        await engine.enqueue({
          clientMutationId: `mark-${memberId}`,
          kind: 'company_attendance.set' as never,
          groupId: 'g-goa',
          clientCreatedAt: '2026-08-09T00:00:00.000Z',
          payload: { memberId, day: '2026-08-09', status: 'present', note: null },
        });
      await vi.advanceTimersByTimeAsync(1000);
    } finally {
      vi.useRealTimers();
    }
    // Other tests' engines share this mock, so count only the requests that carried marks.
    const calls = h.invoke.mock.calls as [
      string,
      { body: { mutations: { clientMutationId: string }[] } },
    ][];
    const sent = calls
      .map(([, options]) => options.body.mutations.map((m) => m.clientMutationId))
      .filter((ids) => ids.some((id) => id.startsWith('mark-')));
    expect(sent).toEqual([['mark-m1', 'mark-m2', 'mark-m3']]);
  });
});

describe('catchUpProgress', () => {
  const mirror = (ids: string[]) =>
    ({ cursors: {}, tables: { groups: Object.fromEntries(ids.map((i) => [i, {}])) } }) as never;

  it('counts loaded groups while more is coming', async () => {
    const { catchUpProgress } = await import('../src/sync/engine');
    expect(catchUpProgress(mirror(['a', 'b']), ['a', 'b', 'c'], true)).toEqual({
      total: 3,
      loaded: 2,
    });
  });

  it('counts a group once however many member rows it has', async () => {
    const { catchUpProgress } = await import('../src/sync/engine');
    expect(catchUpProgress(mirror(['a']), ['a', 'a', 'b', 'b'], true)).toEqual({
      total: 2,
      loaded: 1,
    });
  });

  it('is null when done, complete, or the server said nothing', async () => {
    const { catchUpProgress } = await import('../src/sync/engine');
    expect(catchUpProgress(mirror(['a']), ['a', 'b'], false)).toBeNull();
    expect(catchUpProgress(mirror(['a', 'b']), ['a', 'b'], true)).toBeNull();
    expect(catchUpProgress(mirror([]), undefined, true)).toBeNull();
  });
});

describe('a session the server has ended', () => {
  const unauthorized = () => ({
    data: null,
    error: Object.assign(new Error('Edge Function returned a non-2xx status code'), {
      context: { status: 401, json: async () => ({ message: 'Invalid JWT' }) },
    }),
  });

  it('is ended locally (queue kept) and the door says so, instead of retrying forever', async () => {
    const { hasLostSession, clearSessionLost } = await import('../src/lib/sessionLost');
    clearSessionLost();
    online();
    h.invoke.mockResolvedValue(unauthorized());
    h.refresh.mockResolvedValue({
      error: Object.assign(new Error('Invalid Refresh Token: Session Not Found'), { status: 400 }),
    });
    const engine = new SyncEngine();
    await engine.flush();
    expect(h.refresh).toHaveBeenCalledTimes(1);
    expect(h.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(hasLostSession()).toBe(true);
  });

  it('stays signed in when the refresh works', async () => {
    const { hasLostSession, clearSessionLost } = await import('../src/lib/sessionLost');
    clearSessionLost();
    online();
    h.invoke.mockResolvedValue(unauthorized());
    h.refresh.mockResolvedValue({ error: null });
    await new SyncEngine().flush();
    expect(h.signOut).not.toHaveBeenCalled();
    expect(hasLostSession()).toBe(false);
  });
});

describe('a bill the server split without someone who had left', () => {
  const answer = (status: string) => ({
    data: {
      outcomes: [{ clientMutationId: 'm-1', status, result: { droppedMemberIds: ['m-joseph'] } }],
      changes: [],
      cursors: {},
      serverTime: 't',
    },
    error: null,
  });

  it('tells the app once, on the fresh write and not on a replay', async () => {
    online();
    const told = vi.fn();
    const engine = new SyncEngine();
    engine.onLeftOut(told);
    h.invoke.mockResolvedValue(answer('applied'));
    await engine.flush();
    expect(told).toHaveBeenCalledTimes(1);

    h.invoke.mockResolvedValue(answer('duplicate'));
    await engine.flush();
    expect(told).toHaveBeenCalledTimes(1);
  });
});

describe('isUnsyncedGroup', () => {
  const queued = (kind: MutationKind, groupId: string): QueuedMutation =>
    ({ clientMutationId: `${kind}-${groupId}`, kind, groupId }) as unknown as QueuedMutation;

  it('is a group whose create is queued and whose row the server never sent', () => {
    expect(isUnsyncedGroup(emptyMirror(), [queued(MutationKind.GroupCreate, 'g-1')], 'g-1')).toBe(
      true,
    );
  });

  it('is not a group the server has sent, even with its create still queued', () => {
    const mirror = emptyMirror();
    (mirror.tables as Record<string, Record<string, unknown>>)[SyncTable.Groups] = {
      'g-1': { id: 'g-1' },
    };
    expect(isUnsyncedGroup(mirror, [queued(MutationKind.GroupCreate, 'g-1')], 'g-1')).toBe(false);
  });

  it('is not a group with only edits queued, or another group’s create', () => {
    expect(isUnsyncedGroup(emptyMirror(), [queued(MutationKind.GroupUpdate, 'g-1')], 'g-1')).toBe(
      false,
    );
    expect(isUnsyncedGroup(emptyMirror(), [queued(MutationKind.GroupCreate, 'g-2')], 'g-1')).toBe(
      false,
    );
    expect(isUnsyncedGroup(emptyMirror(), [queued(MutationKind.GroupCreate, '')], '')).toBe(false);
  });
});
