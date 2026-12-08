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
let tail: Promise<unknown> = Promise.resolve();
const slow = <T>(task: () => Promise<T>): Promise<T> => {
  const r = tail.then(async () => {
    await new Promise((x) => setTimeout(x, 1));
    return task();
  });
  tail = r.then(
    () => undefined,
    () => undefined,
  );
  return r;
};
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
    writeCursors: (cursors: Record<string, number>) =>
      slow(async () => {
        h.disk.cursors = { ...cursors };
      }),
    readQueue: async () => [...h.disk.queue],
    writeQueue: (queue: QueuedMutation[]) =>
      slow(async () => {
        h.disk.queue = [...queue];
      }),
    appendQueue: (mutation: QueuedMutation) =>
      slow(async () => {
        h.disk.queue = [...h.disk.queue, mutation];
      }),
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

describe('a mutation enqueued while a flush is writing its tail', () => {
  it('keeps every queued mutation', async () => {
    online();
    let calls = 0;
    h.invoke.mockImplementation(() => {
      calls += 1;
      if (calls > 1) return new Promise(() => {});
      return new Promise((resolve) =>
        setTimeout(
          () =>
            resolve({
              data: {
                ...discoveryResponse(),
                outcomes: [{ clientMutationId: 'm-0', status: 'applied' }],
              },
              error: null,
            }),
          6,
        ),
      );
    });
    const engine = new SyncEngine();
    const ids = Array.from({ length: 14 }, (_, i) => `m-${i}`);
    for (const id of ids) {
      await engine.enqueue({
        clientMutationId: id,
        kind: 'group.update' as never,
        groupId: 'g-goa',
        clientCreatedAt: '2026-09-01T00:00:00.000Z',
        payload: { name: id },
      });
    }
    await new Promise((x) => setTimeout(x, 50));
    const expected = ids.slice(1);
    const mem = engine.getState().queue.map((m) => m.clientMutationId);
    const disk = h.disk.queue.map((m) => m.clientMutationId);
    expect(expected.filter((id) => !mem.includes(id))).toEqual([]);
    expect(expected.filter((id) => !disk.includes(id))).toEqual([]);
  });
});

describe('persist of a large first sync', () => {
  it('writes the same rows as a change-by-change replay, in the same order', async () => {
    online();
    const changes: unknown[] = [];
    const expected = new Map<string, string>();
    for (let i = 0; i < 3000; i += 1) {
      const id = `x-${i % 700}`;
      const deleted = i % 11 === 0;
      changes.push({
        table: 'expenses',
        groupId: 'g-goa',
        seq: i + 10,
        deleted: deleted || undefined,
        row: { id, n: i },
      });
      expected.delete(id);
      if (!deleted) expected.set(id, `${i + 10}`);
    }
    const base = discoveryResponse();
    h.invoke.mockResolvedValueOnce({
      data: { ...base, changes: [...base.changes, ...changes], cursors: { 'g-goa': 4000 } },
      error: null,
    });
    const engine = new SyncEngine();
    await engine.flush();
    const got = new Map(
      [...h.disk.rows.values()]
        .filter((r) => r.table === 'expenses')
        .map((r) => [r.id, `${r.seq}`] as const),
    );
    expect(got).toEqual(expected);
    // Insertion order is last-write order, as the old splice + push produced.
    expect([...got.keys()]).toEqual([...expected.keys()]);
  });
});
