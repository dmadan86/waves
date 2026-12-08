/**
 * Data-loss guards for the client sync engine: ordering, backoff, idempotency
 * keys, partial batches, refusals, kill mid-push, deletes racing edits and a
 * wrong clock. Same fake network / fake `sync` / shared in-memory disk as
 * syncEngine.test.ts; two `new SyncEngine()`s are two launches of one phone.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { QueuedMutation } from '@waves/core';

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
  /** Holds the next readQueue until released, to make a slow startup read. */
  queueGate: null as Promise<void> | null,
  /** Makes queue writes take a moment, so callers can interleave with them. */
  writeDelayMs: 0,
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
    readQueue: async () => {
      const gate = h.queueGate;
      h.queueGate = null;
      const snapshot = [...h.disk.queue];
      if (gate) await gate;
      return snapshot;
    },
    writeQueue: async (queue: QueuedMutation[]) => {
      if (h.faults.writeQueue) throw h.faults.writeQueue;
      if (h.writeDelayMs) await new Promise((r) => setTimeout(r, h.writeDelayMs));
      h.disk.queue = [...queue];
    },
    appendQueue: async (mutation: QueuedMutation) => {
      if (h.writeDelayMs) await new Promise((r) => setTimeout(r, h.writeDelayMs));
      h.disk.queue = [...h.disk.queue, mutation];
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

const { SyncEngine } = await import('../src/sync/engine');

const online = () => h.net.mockResolvedValue({ isInternetReachable: true });
const mut = (id: string, groupId = 'g1', extra: object = {}) => ({
  clientMutationId: id,
  kind: 'group.update' as never,
  groupId,
  clientCreatedAt: '2026-11-01T00:00:00.000Z',
  payload: { name: id },
  ...extra,
});
const ok = (outcomes: object[] = [], changes: object[] = [], cursors = {}) => ({
  data: { outcomes, changes, cursors, serverTime: 't' },
  error: null,
});
const sentIds = (call: number) =>
  (h.invoke.mock.calls[call]?.[1].body.mutations as { clientMutationId: string }[]).map(
    (m) => m.clientMutationId,
  );
// The server as it should behave: every mutation it is sent is applied.
const echo = () =>
  h.invoke.mockImplementation(
    async (_: string, { body }: { body: { mutations: { clientMutationId: string }[] } }) =>
      ok(body.mutations.map((m) => ({ clientMutationId: m.clientMutationId, status: 'applied' }))),
  );
const down = () => h.invoke.mockResolvedValueOnce({ data: null, error: { message: 'offline' } });
const reject = (id: string, code = 'VALIDATION_FAILED') =>
  ({ clientMutationId: id, status: 'rejected', code, message: `${code}: no` }) as const;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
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
  h.queueGate = null;
  h.writeDelayMs = 0;
  online();
});

describe('queue ordering and backoff', () => {
  it('sends in the order made, and a failed head holds its own group but not another', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(1_000_000);
    const engine = new SyncEngine();
    echo();
    down(); // the enqueue-triggered flush for the first mutation fails
    await engine.enqueue(mut('a1', 'gA'));
    await engine.flush();
    await engine.enqueue(mut('a2', 'gA', { kind: 'group.rename' as never }));
    await engine.enqueue(mut('b1', 'gB'));
    await engine.flush();

    const sent = h.invoke.mock.calls.map((_, i) => sentIds(i));
    expect(sent[0]).toEqual(['a1']);
    // a1 is backing off: a2 (behind it) is held, b1 (other group) goes out.
    expect(sent.flat().filter((id) => id === 'a2')).toEqual([]);
    expect(sent.some((ids) => ids.includes('b1'))).toBe(true);
    expect(engine.getState().queue.map((m) => m.clientMutationId)).toEqual(['a1', 'a2']);
  });

  it('backs off 2s then 4s, and resends the same id, time and payload when due', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(5_000_000);
    const engine = new SyncEngine();
    echo();
    down();
    await engine.enqueue(mut('m1'));
    await engine.flush();
    expect(engine.getState().queue[0]?.nextAttemptAt).toBe(5_002_000);

    await engine.flush(); // too early: nothing sent
    expect(sentIds(h.invoke.mock.calls.length - 1)).toEqual([]);

    vi.setSystemTime(5_002_000);
    down();
    await engine.flush();
    expect(engine.getState().queue[0]?.attempts).toBe(2);
    expect(engine.getState().queue[0]?.nextAttemptAt).toBe(5_002_000 + 4000);

    vi.setSystemTime(5_006_000);
    await engine.flush();
    const bodies = h.invoke.mock.calls
      .map((c) => c[1].body.mutations as { clientMutationId: string }[])
      .filter((b) => b.length > 0);
    expect(bodies).toHaveLength(3);
    expect(bodies[2]).toEqual(bodies[0]); // same idempotency key, stamp and payload every time
    expect(engine.getState().queue).toEqual([]);
    expect(h.disk.queue).toEqual([]);
  });

  it('never leaves a mutation waiting longer than the backoff cap after the clock moves back', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(9_000_000_000);
    const engine = new SyncEngine();
    echo();
    down();
    await engine.enqueue(mut('m1'));
    await engine.flush();
    // The phone's clock is corrected back by a day (or the user fixed a wrong date).
    vi.setSystemTime(9_000_000_000 - 86_400_000);
    await engine.flush();
    expect(sentIds(h.invoke.mock.calls.length - 1)).toEqual(['m1']);
  });

  it('sends a mutation stamped in the future (fast clock when it was made) straight away', async () => {
    const engine = new SyncEngine();
    h.invoke.mockResolvedValue(ok());
    await engine.enqueue(mut('future', 'g1', { clientCreatedAt: '2031-01-01T00:00:00.000Z' }));
    await engine.flush();
    expect(sentIds(0)).toEqual(['future']);
  });
});

describe('a batch that half works', () => {
  it('drops the applied, keeps the refused (blocking its group), keeps the unanswered', async () => {
    const engine = new SyncEngine();
    h.invoke.mockResolvedValue(ok());
    await engine.hydrate();
    // Queue three in one group plus one elsewhere without letting flushes answer.
    h.invoke.mockResolvedValueOnce(
      ok([{ clientMutationId: 'm1', status: 'applied' }, reject('m2')]),
    );
    await engine.enqueue(mut('m1'));
    await engine.enqueue(mut('m2', 'g1', { kind: 'group.rename' as never }));
    await engine.enqueue(mut('m3', 'g1', { kind: 'group.archive' as never }));
    await engine.enqueue(mut('o1', 'g2'));
    await engine.flush();
    await engine.flush();

    const ids = engine.getState().queue.map((m) => m.clientMutationId);
    expect(ids).not.toContain('m1');
    expect(ids).toContain('m2');
    expect(ids).toContain('m3');
    expect(engine.getState().rejected.map((r) => r.clientMutationId)).toEqual(['m2']);
    expect(h.disk.queue.find((m) => m.clientMutationId === 'm2')?.rejection?.code).toBe(
      'VALIDATION_FAILED',
    );
    // Later flushes never resend the refused one, nor what waits behind it.
    const resent = h.invoke.mock.calls.slice(2).flatMap((_, i) => sentIds(i + 2));
    expect(resent).not.toContain('m2');
    expect(resent).not.toContain('m3');
  });

  it('does not loop on a refusal, keeps it across a restart, and sends it again on retry', async () => {
    const engine = new SyncEngine();
    h.invoke.mockResolvedValueOnce(ok([reject('bad')]));
    await engine.enqueue(mut('bad'));
    await engine.flush();
    echo();
    await engine.flush();
    await engine.flush();
    const sentBefore = h.invoke.mock.calls.flatMap((_, i) => sentIds(i));
    expect(sentBefore).toEqual(['bad']); // refused once, never resent on its own

    const relaunch = new SyncEngine();
    await relaunch.hydrate();
    expect(relaunch.getState().rejected.map((r) => r.clientMutationId)).toEqual(['bad']);

    await relaunch.retry('bad');
    await relaunch.flush();
    expect(h.invoke.mock.calls.flatMap((_, i) => sentIds(i))).toEqual(['bad', 'bad']);
    expect(relaunch.getState().queue).toEqual([]);
  });

  it('keeps a mutation whose server answer never named it', async () => {
    const engine = new SyncEngine();
    h.invoke.mockResolvedValue(ok([{ clientMutationId: 'someone-else', status: 'applied' }]));
    await engine.enqueue(mut('mine'));
    await engine.flush();
    expect(h.disk.queue.map((m) => m.clientMutationId)).toEqual(['mine']);
  });
});

describe('the app is killed mid-push', () => {
  it('resends the very same id after relaunch, and a duplicate answer drains it', async () => {
    const first = new SyncEngine();
    // The request is on the wire; the process dies before any answer.
    h.invoke.mockReturnValueOnce(new Promise(() => {}));
    await first.enqueue(mut('inflight'));
    await Promise.resolve();
    expect(h.disk.queue.map((m) => m.clientMutationId)).toEqual(['inflight']);

    const second = new SyncEngine();
    h.invoke.mockResolvedValue(ok([{ clientMutationId: 'inflight', status: 'duplicate' }]));
    await second.flush();
    expect(sentIds(h.invoke.mock.calls.length - 1)).toEqual(['inflight']);
    expect(second.getState().queue).toEqual([]);
    expect(h.disk.queue).toEqual([]);
  });

  it('keeps what was on disk when a change is made before hydration finishes', async () => {
    h.disk.queue = [
      {
        ...mut('old'),
        seq: 1,
        attempts: 0,
        nextAttemptAt: 0,
        lastError: null,
        rejection: null,
      } as never,
    ];
    h.invoke.mockResolvedValue(ok());
    const engine = new SyncEngine(); // not hydrated yet
    await engine.enqueue(mut('new'));
    await engine.flush();
    const everSent = h.invoke.mock.calls.flatMap((_, i) => sentIds(i));
    expect(everSent).toContain('old');
    expect(everSent).toContain('new');
  });

  const onDisk = (id: string) =>
    ({
      ...mut(id),
      seq: 1,
      attempts: 0,
      nextAttemptAt: 0,
      lastError: null,
      rejection: null,
    }) as never;

  it('keeps disk items and the new one when enqueue lands during the startup hydrate', async () => {
    h.disk.queue = [onDisk('old')];
    h.invoke.mockResolvedValue(ok());
    const engine = new SyncEngine();
    let release!: () => void;
    h.queueGate = new Promise<void>((resolve) => (release = resolve));
    const startup = engine.hydrate(); // slow: reads the disk, then waits
    const enqueued = engine.enqueue(mut('A')); // must wait for that same read
    await new Promise((resolve) => setTimeout(resolve, 5));
    release();
    await Promise.all([startup, enqueued]);
    await engine.enqueue(mut('B'));
    expect(engine.getState().queue.map((m) => m.clientMutationId)).toEqual(['old', 'A', 'B']);
    expect(h.disk.queue.map((m) => m.clientMutationId)).toEqual(['old', 'A', 'B']);
  });

  it('keeps both when two enqueues land before hydration', async () => {
    h.disk.queue = [onDisk('old')];
    h.invoke.mockResolvedValue(ok());
    const engine = new SyncEngine();
    await Promise.all([engine.enqueue(mut('A')), engine.enqueue(mut('B'))]);
    expect(h.disk.queue.map((m) => m.clientMutationId)).toEqual(['old', 'A', 'B']);
  });

  it('re-reads the disk on a deliberate hydrate after the first one finished', async () => {
    const engine = new SyncEngine();
    await engine.hydrate();
    h.disk.queue = [onDisk('later')];
    await engine.hydrate();
    expect(engine.getState().queue.map((m) => m.clientMutationId)).toEqual(['later']);
  });

  it('applies an answer for a flush that raced a newer edit without losing the edit', async () => {
    const engine = new SyncEngine();
    let release!: (value: unknown) => void;
    h.invoke.mockReturnValueOnce(new Promise((resolve) => (release = resolve)));
    await engine.enqueue(mut('one'));
    await engine.enqueue(mut('two', 'g2'));
    release(ok([{ clientMutationId: 'one', status: 'applied' }]));
    h.invoke.mockResolvedValue(ok([{ clientMutationId: 'two', status: 'applied' }]));
    await engine.flush();
    await engine.flush();
    expect(engine.getState().queue).toEqual([]);
    expect(h.disk.queue).toEqual([]);
  });
});

describe('deletes racing edits', () => {
  const expenseRow = (extra: object = {}) => ({
    id: 'e1',
    group_id: 'g1',
    deleted_at: null,
    ...extra,
  });
  const change = (seq: number, row: object, deleted = false) => ({
    table: 'expenses',
    groupId: 'g1',
    seq,
    row,
    ...(deleted ? { deleted: true } : {}),
  });

  it('a tombstone is not undone by an older copy that arrives in a later pull', async () => {
    const engine = new SyncEngine();
    h.invoke.mockResolvedValueOnce(ok([], [change(5, expenseRow({ deleted_at: 'x' }))], { g1: 5 }));
    await engine.flush();
    h.invoke.mockResolvedValueOnce(ok([], [change(3, expenseRow())]));
    await engine.flush();
    const row = engine.getState().mirror.tables.expenses?.e1 as { deleted_at: string | null };
    expect(row.deleted_at).toBe('x');
    expect(engine.getState().mirror.cursors.g1).toBe(5);
    expect((h.disk.rows.get('expenses:e1')?.row as { deleted_at: string }).deleted_at).toBe('x');
  });

  it('keeps an offline edit of an expense somebody else deleted, as a visible refusal', async () => {
    const engine = new SyncEngine();
    h.invoke.mockResolvedValueOnce(ok([], [change(2, expenseRow())], { g1: 2 }));
    await engine.flush();
    h.invoke.mockResolvedValueOnce(
      ok([reject('edit', 'NOT_FOUND')], [change(6, expenseRow({ deleted_at: 'x' }))], { g1: 6 }),
    );
    await engine.enqueue(
      mut('edit', 'g1', { kind: 'expense.update' as never, payload: { expenseId: 'e1' } }),
    );
    await engine.flush();
    expect(engine.getState().rejected.map((r) => r.clientMutationId)).toEqual(['edit']);
    expect(h.disk.queue.map((m) => m.clientMutationId)).toEqual(['edit']);
  });

  it('concurrent edits: the higher server seq wins whatever order the pulls land in', async () => {
    const engine = new SyncEngine();
    h.invoke.mockResolvedValueOnce(
      ok([], [change(7, expenseRow({ v: 'theirs' })), change(4, expenseRow({ v: 'mine' }))], {
        g1: 7,
      }),
    );
    await engine.flush();
    expect((engine.getState().mirror.tables.expenses?.e1 as { v: string }).v).toBe('theirs');
  });
});

describe('latent: server cursors and deleted flag', () => {
  const row = { id: 'e1', group_id: 'g1', deleted_at: null };
  const change = (seq: number, deleted = false) => ({
    table: 'expenses',
    groupId: 'g1',
    seq,
    row,
    ...(deleted ? { deleted: true } : {}),
  });

  it('a deleted:true change is removed from disk too, so a relaunch does not bring it back', async () => {
    const engine = new SyncEngine();
    h.invoke.mockResolvedValueOnce(ok([], [change(2)], { g1: 2 }));
    await engine.flush();
    expect(h.disk.rows.has('expenses:e1')).toBe(true);
    h.invoke.mockResolvedValueOnce(ok([], [change(3, true)], { g1: 3 }));
    await engine.flush();
    expect(h.disk.rows.has('expenses:e1')).toBe(false);
    const relaunch = new SyncEngine();
    await relaunch.hydrate();
    expect(relaunch.getState().mirror.tables.expenses?.e1).toBeUndefined();
  });

  // The server pins a group's cursor below rows it already sent from another table
  // when one table was cut off at a page. Keeping the local (higher) cursor here
  // would skip the cut-off rows for good, so the server's cursor must win.
  it('takes the server cursor even when it is lower than the seq just applied', async () => {
    const engine = new SyncEngine();
    h.invoke.mockResolvedValueOnce(ok([], [change(9)], { g1: 4 }));
    await engine.flush();
    expect(engine.getState().mirror.cursors.g1).toBe(4);
    expect(h.disk.cursors.g1).toBe(4);
  });
});

describe('a mutation enqueued while a flush is writing its tail', () => {
  it('keeps every queued mutation in memory and on disk', async () => {
    h.writeDelayMs = 1;
    let calls = 0;
    h.invoke.mockImplementation(() => {
      calls += 1;
      if (calls > 1) return new Promise(() => {});
      return new Promise((resolve) =>
        setTimeout(() => resolve(ok([{ clientMutationId: 'm-0', status: 'applied' }])), 6),
      );
    });
    const engine = new SyncEngine();
    const ids = Array.from({ length: 14 }, (_, i) => `m-${i}`);
    for (const id of ids) await engine.enqueue(mut(id));
    await new Promise((r) => setTimeout(r, 50));
    const expected = ids.slice(1);
    expect(engine.getState().queue.map((m) => m.clientMutationId)).toEqual(expected);
    expect(h.disk.queue.map((m) => m.clientMutationId)).toEqual(expected);
  });
});

describe('persist of a large first sync', () => {
  it('writes the same rows as a change-by-change replay, in the same order', async () => {
    const changes: object[] = [];
    const expected = new Map<string, string>();
    for (let i = 0; i < 3000; i += 1) {
      const id = `x-${i % 700}`;
      const deleted = i % 11 === 0;
      changes.push({
        table: 'expenses',
        groupId: 'g1',
        seq: i + 10,
        deleted: deleted || undefined,
        row: { id, n: i },
      });
      expected.delete(id);
      if (!deleted) expected.set(id, `${i + 10}`);
    }
    h.invoke.mockResolvedValueOnce(ok([], changes, { g1: 4000 }));
    await new SyncEngine().flush();
    const got = new Map([...h.disk.rows.values()].map((r) => [r.id, `${r.seq}`] as const));
    expect(got).toEqual(expected);
    // Insertion order is last-write order, as the old splice + push produced.
    expect([...got.keys()]).toEqual([...expected.keys()]);
  });
});
