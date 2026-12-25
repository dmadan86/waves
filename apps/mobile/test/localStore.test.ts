/**
 * The local store under two callers at once.
 *
 * This is the shape of the bug that produced `Call to function
 * 'NativeDatabase.prepareAsync' has been rejected.` on cold start. Nothing in
 * the app calls the store from one place: a flush persisting a server answer,
 * a keystroke saving a draft and a tap queueing a mutation are all in flight
 * within the same second of launch.
 *
 * expo-sqlite's `withTransactionAsync` is — in its own source — `BEGIN`,
 * the task, `COMMIT`, run on the *shared* connection. So a second caller's
 * `BEGIN` arrives inside the first one's transaction, SQLite refuses it, and
 * the rollback that follows throws away work that belonged to somebody else.
 * The fake below is faithful about exactly that and nothing else.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { QueuedMutation } from '@waves/core';

/**
 * A pause long enough for another caller to interleave, if it can.
 *
 * `setTimeout(0)` by default, because the concurrency cases below want a real
 * timer turn. The two bulk cases (a thousand statements each) switch to
 * `setImmediate`: still a macrotask, so callers can still interleave, but free
 * of the timer clamp — on a loaded Windows machine that clamp is ~15ms, and a
 * thousand of them under `--coverage` ran those tests into their timeout.
 */
const ticks = { immediate: false };
const tick = () =>
  new Promise((resolve) => {
    if (ticks.immediate) setImmediate(resolve);
    else setTimeout(resolve, 0);
  });

class FakeDatabase {
  inTransaction = false;
  /** Statements that actually ran, in order. */
  readonly statements: string[] = [];
  /** How deep the nesting got. More than one means the lock is not working. */
  concurrent = 0;
  private live = 0;
  readonly mirrorRows = new Map<
    string,
    { table_name: string; id: string; group_id: string; seq: number; json: string }
  >();
  readonly pendingMutations = new Map<
    string,
    { client_mutation_id: string; seq: number; json: string }
  >();
  readonly cursors = new Map<string, number>();
  readonly drafts = new Map<string, { key: string; json: string; saved_at: string }>();
  readonly e2eeRecords = new Map<
    string,
    { group_id: string; id: string; kind: string; json: string }
  >();
  readonly e2eeOutbox = new Map<
    string,
    { id: string; group_id: string; msg_json: string; created_at: string }
  >();
  /** The single-row hold stamp. Null when nothing is being kept. */
  retained: { owner_id: string; retained_at: string } | null = null;
  // Defaults to the current schema version so the one-time migrations
  // (driver.migrate) are a no-op for these tests; each step is exercised on its
  // own below by seeding an older version.
  userVersion = 4;
  /** Make every cursor delete throw, to test the best-effort reset. */
  failCursorDelete = false;

  private async enter<T>(run: () => Promise<T>): Promise<T> {
    this.live += 1;
    this.concurrent = Math.max(this.concurrent, this.live);
    try {
      return await run();
    } finally {
      this.live -= 1;
    }
  }

  async execAsync(source: string): Promise<void> {
    await this.enter(async () => {
      await tick();
      const command = source.trim().split(/\s+/)[0]?.toUpperCase();
      if (command === 'BEGIN') {
        if (this.inTransaction) {
          throw new Error('cannot start a transaction within a transaction');
        }
        this.inTransaction = true;
      } else if (command === 'COMMIT' || command === 'ROLLBACK') {
        if (!this.inTransaction) {
          throw new Error(`cannot ${command.toLowerCase()} - no transaction is active`);
        }
        this.inTransaction = false;
      }
      const setVersion = source.trim().match(/^PRAGMA\s+user_version\s*=\s*(\d+)/i);
      if (setVersion) this.userVersion = Number(setVersion[1]);
      this.statements.push(source.trim());
    });
  }

  async runAsync(source: string, params: unknown[] = []): Promise<void> {
    await this.enter(async () => {
      await tick();
      // Three tokens, so `INSERT INTO drafts` and `INSERT INTO
      // pending_mutations` stay tellable apart — the whole point of one test.
      const statement = source.trim().split(/\s+/).slice(0, 3).join(' ');
      this.statements.push(statement);

      if (statement === 'INSERT INTO mirror_rows') {
        const [tableName, id, groupId, seq, json] = params as [
          string,
          string,
          string,
          number,
          string,
        ];
        this.mirrorRows.set(`${tableName}:${id}`, {
          table_name: tableName,
          id,
          group_id: groupId,
          seq,
          json,
        });
        return;
      }
      if (statement === 'DELETE FROM mirror_rows') {
        if (source.includes('group_id = ?')) {
          const [groupId] = params as [string];
          for (const [key, row] of [...this.mirrorRows]) {
            if (row.group_id === groupId) this.mirrorRows.delete(key);
          }
        } else {
          this.mirrorRows.clear();
        }
        return;
      }
      if (statement === 'INSERT INTO pending_mutations' || statement === 'INSERT OR REPLACE') {
        const [clientMutationId, seq, json] = params as [string, number, string];
        this.pendingMutations.set(clientMutationId, {
          client_mutation_id: clientMutationId,
          seq,
          json,
        });
        return;
      }
      if (statement === 'DELETE FROM pending_mutations') {
        // The store holds back rows it could not decrypt (`clearQueueRows`), so
        // this has to honour the NOT IN clause rather than always clearing.
        if (source.includes('NOT IN')) {
          const held = new Set(params as string[]);
          for (const id of [...this.pendingMutations.keys()]) {
            if (!held.has(id)) this.pendingMutations.delete(id);
          }
          return;
        }
        this.pendingMutations.clear();
        return;
      }
      if (statement === 'INSERT INTO sync_cursors') {
        const [groupId, seq] = params as [string, number];
        this.cursors.set(groupId, seq);
        return;
      }
      if (statement === 'DELETE FROM sync_cursors') {
        if (this.failCursorDelete) throw new Error('disk I/O error');
        if (source.includes('group_id = ?')) {
          const [groupId] = params as [string];
          this.cursors.delete(groupId);
        } else {
          this.cursors.clear();
        }
        return;
      }
      if (statement === 'INSERT INTO drafts') {
        const [key, json, savedAt] = params as [string, string, string];
        this.drafts.set(key, { key, json, saved_at: savedAt });
        return;
      }
      if (statement === 'DELETE FROM drafts') {
        if (source.includes('key = ?')) {
          const [key] = params as [string];
          this.drafts.delete(key);
        } else {
          this.drafts.clear();
        }
        return;
      }
      if (statement === 'INSERT INTO e2ee_records') {
        const [groupId, id, kind, json] = params as [string, string, string, string];
        this.e2eeRecords.set(`${groupId}:${id}`, { group_id: groupId, id, kind, json });
        return;
      }
      if (statement === 'DELETE FROM e2ee_records') {
        this.e2eeRecords.clear();
        return;
      }
      if (statement === 'INSERT INTO e2ee_outbox') {
        const [id, groupId, msgJson, createdAt] = params as [string, string, string, string];
        this.e2eeOutbox.set(id, {
          id,
          group_id: groupId,
          msg_json: msgJson,
          created_at: createdAt,
        });
        return;
      }
      if (statement === 'DELETE FROM e2ee_outbox') {
        if (source.includes('id = ?')) this.e2eeOutbox.delete((params as [string])[0]);
        else this.e2eeOutbox.clear();
        return;
      }
      if (statement === 'INSERT INTO retained_work') {
        const [ownerId, retainedAt] = params as [string, string];
        this.retained = { owner_id: ownerId, retained_at: retainedAt };
        return;
      }
      if (statement === 'DELETE FROM retained_work') {
        this.retained = null;
        return;
      }
      // Used only by the one-time encryption migration.
      if (statement === 'UPDATE mirror_rows SET') {
        const [json, tableName, id] = params as [string, string, string];
        const rec = this.mirrorRows.get(`${tableName}:${id}`);
        if (rec) rec.json = json;
        return;
      }
      if (statement === 'UPDATE pending_mutations SET') {
        const [json, clientMutationId] = params as [string, string];
        const rec = this.pendingMutations.get(clientMutationId);
        if (rec) rec.json = json;
        return;
      }
      if (statement === 'UPDATE drafts SET') {
        const [json, key] = params as [string, string];
        const rec = this.drafts.get(key);
        if (rec) rec.json = json;
      }
    });
  }

  async getAllAsync<T>(source = '', params: unknown[] = []): Promise<T[]> {
    return this.enter(async () => {
      await tick();
      if (source.includes('FROM mirror_rows')) {
        // The scoped read: `table_name NOT IN (…)` for home, `IN (…)` for deferred.
        const listed = new Set(params as string[]);
        const rows = [...this.mirrorRows.values()];
        if (source.includes('table_name NOT IN'))
          return rows.filter((r) => !listed.has(r.table_name)) as T[];
        if (source.includes('table_name IN'))
          return rows.filter((r) => listed.has(r.table_name)) as T[];
        return rows as T[];
      }
      if (source.includes('FROM e2ee_records')) return [...this.e2eeRecords.values()] as T[];
      if (source.includes('FROM e2ee_outbox')) return [...this.e2eeOutbox.values()] as T[];
      if (source.includes('FROM sync_cursors')) {
        return [...this.cursors].map(([group_id, seq]) => ({ group_id, seq })) as T[];
      }
      if (source.includes('FROM pending_mutations')) {
        return [...this.pendingMutations.values()].sort((a, b) => a.seq - b.seq) as T[];
      }
      if (source.includes('FROM drafts')) {
        return [...this.drafts.values()].sort((a, b) =>
          b.saved_at.localeCompare(a.saved_at),
        ) as T[];
      }
      return [];
    });
  }

  async getFirstAsync<T>(source = '', params: unknown[] = []): Promise<T | null> {
    return this.enter(async () => {
      await tick();
      if (source.includes('user_version')) return { user_version: this.userVersion } as T;
      if (source.includes('FROM retained_work')) return (this.retained as T | null) ?? null;
      const [key] = params as [string];
      return (this.drafts.get(key) as T | undefined) ?? null;
    });
  }

  /** Statements compiled with `prepareAsync`, and how many were finalised. */
  prepared = 0;
  finalized = 0;

  // A prepared statement runs the same way a one-off `runAsync` does; what the
  // fake adds is the count, so a test can see one compile serve many rows.
  async prepareAsync(source: string) {
    this.prepared += 1;
    return {
      executeAsync: (params: unknown[] = []) => this.runAsync(source, params),
      finalizeAsync: async () => {
        this.finalized += 1;
      },
    };
  }

  // Copied in shape from expo-sqlite's own implementation, which is the whole
  // point: it is not atomic against anything else using this connection.
  async withTransactionAsync(task: () => Promise<void>): Promise<void> {
    try {
      await this.execAsync('BEGIN');
      await task();
      await this.execAsync('COMMIT');
    } catch (error) {
      await this.execAsync('ROLLBACK');
      throw error;
    }
  }
}

let database: FakeDatabase;
let openCalls = 0;
let failNextOpen = false;

// The store now seals every json payload (see rowCipher.ts), which pulls in the
// keystore and the RNG. In-memory stand-ins: a Map for SecureStore, Node's own
// CSPRNG for expo-crypto. The crypto itself (@noble/ciphers) is pure JS and runs
// for real, so these tests exercise the true encrypt/decrypt round-trip.
const secure = vi.hoisted(() => ({
  keystore: new Map<string, string>(),
  deletes: [] as string[],
  gets: 0,
}));

vi.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK: 'after-first-unlock',
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'after-first-unlock-this-device-only',
  getItemAsync: async (key: string) => {
    secure.gets += 1;
    return secure.keystore.get(key) ?? null;
  },
  setItemAsync: async (key: string, value: string) => {
    secure.keystore.set(key, value);
  },
  deleteItemAsync: async (key: string) => {
    secure.deletes.push(key);
    secure.keystore.delete(key);
  },
}));

vi.mock('expo-crypto', () => ({
  getRandomBytes: (length: number) => {
    const bytes = new Uint8Array(length);
    globalThis.crypto.getRandomValues(bytes);
    return bytes;
  },
}));

// The store reports a quarantined row through the app's Sentry wrapper, which
// statically imports @sentry/react-native (and through it react-native itself —
// Flow syntax vitest cannot parse). Only the call matters here, so the module is
// replaced by a spy and the reports are asserted below.
const reports = vi.hoisted(() => [] as { error: unknown; where: string }[]);

vi.mock('@/lib/observability', () => ({
  reportHandled: (error: unknown, where: string) => {
    reports.push({ error, where });
  },
}));

vi.mock('expo-sqlite', () => ({
  openDatabaseAsync: async () => {
    openCalls += 1;
    await tick();
    if (failNextOpen) {
      failNextOpen = false;
      throw new Error('unable to open database file');
    }
    return database;
  },
}));

const { createLocalStore } = await import('../src/sync/driver');
const { destroyKey } = await import('../src/sync/rowCipher');

const mutation = (id: string): QueuedMutation =>
  ({
    clientMutationId: id,
    seq: 1,
    kind: 'expense.create',
    groupId: 'g1',
    clientCreatedAt: '2026-01-01T00:00:00.000Z',
    payload: {},
    attempts: 0,
    nextAttemptAt: 0,
    lastError: null,
  }) as unknown as QueuedMutation;

beforeEach(() => {
  ticks.immediate = false;
  database = new FakeDatabase();
  openCalls = 0;
  failNextOpen = false;
  secure.keystore.clear();
  secure.deletes = [];
  secure.gets = 0;
  reports.length = 0;
});

describe('two callers, one connection', () => {
  it('does not nest one transaction inside another', async () => {
    const store = createLocalStore();

    // The cold-start shape: the queue being written while a pull is persisting
    // rows, which is what a tap during the first flush actually looks like.
    await Promise.all([
      store.writeQueue([mutation('a')]),
      store.putRows([
        { table: 'expenses', id: 'e1', groupId: 'g1', seq: 1, row: { id: 'e1' } },
      ] as never),
      store.writeCursors({ g1: 1 }),
    ]);

    expect(database.concurrent).toBe(1);
    expect(database.inTransaction).toBe(false);
    expect(database.statements.filter((s) => s === 'ROLLBACK')).toEqual([]);
  });

  it('keeps a bare write out of somebody else’s transaction', async () => {
    const store = createLocalStore();

    // A draft save is a single statement with no transaction of its own, so
    // without the lock it lands between another caller's BEGIN and COMMIT.
    await Promise.all([
      store.writeQueue([mutation('a')]),
      store.writeDraft('expense:new', { a: 1 }),
    ]);

    const begin = database.statements.indexOf('BEGIN');
    const commit = database.statements.indexOf('COMMIT');
    const draft = database.statements.indexOf('INSERT INTO drafts');
    expect(begin).toBeGreaterThanOrEqual(0);
    expect(commit).toBeGreaterThan(begin);
    // Either wholly before the transaction or wholly after it, never inside.
    expect(draft < begin || draft > commit).toBe(true);
  });

  it('runs the work in the order it was asked for', async () => {
    const store = createLocalStore();
    const order: string[] = [];

    await Promise.all([
      store.writeQueue([mutation('a')]).then(() => order.push('queue')),
      store.writeDraft('k', 1).then(() => order.push('draft')),
      store.clearDraft('k').then(() => order.push('clear')),
    ]);

    expect(order).toEqual(['queue', 'draft', 'clear']);
  });
});

describe('an open that fails', () => {
  it('lets the next call try again instead of failing forever', async () => {
    const store = createLocalStore();
    failNextOpen = true;

    await expect(store.readQueue()).rejects.toThrow('unable to open database file');

    // The whole point: one bad moment at launch must not leave an app that has
    // permanently stopped saving anything until it is killed and reopened.
    await expect(store.readQueue()).resolves.toEqual([]);
    expect(openCalls).toBe(2);
  });

  it('opens once and once only when it works', async () => {
    const store = createLocalStore();
    await Promise.all([store.readQueue(), store.readRows(), store.readCursors()]);
    expect(openCalls).toBe(1);
  });
});

describe('native local store lifecycle', () => {
  it('round-trips rows, cursors, queue and drafts through SQLite', async () => {
    const store = createLocalStore();

    await store.ready();
    await store.putRows([
      { table: 'expenses', id: 'e1', groupId: 'g1', seq: 1, row: { id: 'e1', amount: '100' } },
      { table: 'expenses', id: 'e2', groupId: 'g2', seq: 2, row: { id: 'e2', amount: '200' } },
    ] as never);
    await store.putRows([
      { table: 'expenses', id: 'e1', groupId: 'g1', seq: 3, row: { id: 'e1', amount: '300' } },
    ] as never);
    await store.writeCursors({ g1: 3, g2: 2 });
    await store.writeQueue([mutation('b'), mutation('a')]);
    await store.writeDraft('later', { amount: 200 });
    await store.writeDraft('earlier', { amount: 100 });

    expect(await store.readRows()).toEqual([
      { table: 'expenses', id: 'e1', groupId: 'g1', seq: 3, row: { id: 'e1', amount: '300' } },
      { table: 'expenses', id: 'e2', groupId: 'g2', seq: 2, row: { id: 'e2', amount: '200' } },
    ]);
    expect(await store.readCursors()).toEqual({ g1: 3, g2: 2 });
    expect((await store.readQueue()).map((entry) => entry.clientMutationId)).toEqual(['b', 'a']);
    expect(await store.readDraft('later')).toEqual({ amount: 200 });
    expect((await store.listDrafts()).map((draft) => draft.key).sort()).toEqual([
      'earlier',
      'later',
    ]);
  });

  it('appends one queue row and reads back the same order as a full rewrite', async () => {
    const store = createLocalStore();
    const at = (id: string, seq: number) => ({ ...mutation(id), seq });
    await store.writeQueue([at('a', 1), at('b', 2)]);
    await store.appendQueue!(at('c', 3));
    await store.appendQueue!(at('d', 4));
    // A fold rewrites everything; an append after it still lands last.
    await store.writeQueue([at('a', 1), at('d', 4)]);
    await store.appendQueue!(at('e', 5));
    expect((await store.readQueue()).map((entry) => entry.clientMutationId)).toEqual([
      'a',
      'd',
      'e',
    ]);
    // Same id again replaces, never duplicates.
    await store.appendQueue!({ ...at('e', 5), attempts: 2 });
    const queue = await store.readQueue();
    expect(queue.map((entry) => entry.clientMutationId)).toEqual(['a', 'd', 'e']);
    expect(queue[2].attempts).toBe(2);
  });

  it('forgets one group, its cursor, and replaces the queue in one transaction', async () => {
    const store = createLocalStore();
    await store.putRows([
      { table: 'expenses', id: 'e1', groupId: 'g1', seq: 1, row: { id: 'e1' } },
      { table: 'expenses', id: 'e2', groupId: 'g2', seq: 2, row: { id: 'e2' } },
    ] as never);
    await store.writeCursors({ g1: 1, g2: 2 });
    await store.writeQueue([mutation('a'), mutation('b')]);

    await store.forgetGroup('g1', [mutation('b')]);

    expect(await store.readRows()).toEqual([
      { table: 'expenses', id: 'e2', groupId: 'g2', seq: 2, row: { id: 'e2' } },
    ]);
    expect(await store.readCursors()).toEqual({ g2: 2 });
    expect((await store.readQueue()).map((entry) => entry.clientMutationId)).toEqual(['b']);
  });

  it('clears drafts and resets all persisted tables', async () => {
    const store = createLocalStore();
    await store.putRows([
      { table: 'expenses', id: 'e1', groupId: 'g1', seq: 1, row: { id: 'e1' } },
    ] as never);
    await store.writeCursors({ g1: 1 });
    await store.writeQueue([mutation('a')]);
    await store.writeDraft('expense:new', { amount: 100 });

    await store.clearDraft('expense:new');
    expect(await store.readDraft('expense:new')).toBeNull();

    await store.writeDraft('expense:new', { amount: 100 });
    await store.reset();

    expect(await store.readRows()).toEqual([]);
    expect(await store.readCursors()).toEqual({});
    expect(await store.readQueue()).toEqual([]);
    expect(await store.listDrafts()).toEqual([]);
  });

  it('keeps the queue, the drafts and the key when a session is lost, not left', async () => {
    // The data-loss bug in one assertion. `retainUnsent` is what a revoked
    // token now reaches instead of `reset`: the ledger goes, because the server
    // has it, and the two things nothing else in the world holds stay exactly
    // where they are.
    const DEK = 'waves.mirror.dek.v1';
    const store = createLocalStore();
    await store.putRows([
      { table: 'expenses', id: 'e1', groupId: 'g1', seq: 1, row: { id: 'e1' } },
    ] as never);
    await store.writeCursors({ g1: 1 });
    await store.writeQueue([mutation('a'), mutation('b')]);
    await store.writeDraft('expense:new', { amount: 100 });

    const deletesBefore = secure.deletes.filter((key) => key === DEK).length;
    await store.retainUnsent('ana', '2026-09-12T10:00:00.000Z');

    expect((await store.readQueue()).map((entry) => entry.clientMutationId)).toEqual(['a', 'b']);
    expect(await store.readDraft('expense:new')).toEqual({ amount: 100 });
    // No crypto-erase: a queue kept under a destroyed key is a queue nobody can
    // read, which would be the same loss by a slower route.
    expect(secure.deletes.filter((key) => key === DEK).length).toBe(deletesBefore);
    // And the ledger is gone, exactly as on a sign-out.
    expect(await store.readRows()).toEqual([]);
    expect(await store.readCursors()).toEqual({});
  });

  it('stamps the hold with its owner in the same transaction that drops the mirror', async () => {
    // Both or neither. Unsent work on disk with no stamp beside it is work
    // nobody may adopt, so a kill between the two must not be able to produce
    // one — the store's only defence is the transaction.
    const store = createLocalStore();
    await store.putRows([
      { table: 'expenses', id: 'e1', groupId: 'g1', seq: 1, row: { id: 'e1' } },
    ] as never);
    await store.writeQueue([mutation('a')]);

    await store.retainUnsent('ana', '2026-09-12T10:00:00.000Z');

    const begins = database.statements.filter((statement) => statement === 'BEGIN').length;
    expect(begins).toBeGreaterThan(0);
    expect(await store.readRetained()).toEqual({
      ownerId: 'ana',
      retainedAt: '2026-09-12T10:00:00.000Z',
    });
  });

  it('drops the stamp when the owner comes back, and when anyone wipes', async () => {
    const store = createLocalStore();
    await store.retainUnsent('ana', '2026-09-12T10:00:00.000Z');

    await store.clearRetained();
    expect(await store.readRetained()).toBeNull();

    // A wipe takes the stamp with it too: one left behind would point at a
    // queue that no longer exists.
    await store.retainUnsent('ana', '2026-09-12T10:00:00.000Z');
    await store.reset();
    expect(await store.readRetained()).toBeNull();
  });

  it('reports nothing held on a phone that has never lost a session', async () => {
    const store = createLocalStore();
    await store.ready();
    expect(await store.readRetained()).toBeNull();
  });

  it('hydrates a large mirror without dropping rows on the chunked parse path', async () => {
    // 1,025 rows is three HYDRATE_CHUNKs (512) with a remainder of one, so the
    // parse yields twice and the last chunk is a single row. What is under
    // test is the chunked read, not the timer, so each fake statement yields
    // with setImmediate rather than a clamped setTimeout (see `tick`).
    ticks.immediate = true;
    const store = createLocalStore();
    const rows = Array.from({ length: 1_025 }, (_, index) => ({
      table: 'expenses',
      id: `e${index}`,
      groupId: `g${index % 3}`,
      seq: index + 1,
      row: { id: `e${index}`, amount: String(index) },
    }));

    await store.putRows(rows as never);

    const hydrated = await store.readRows();
    expect(hydrated).toHaveLength(rows.length);
    expect(hydrated[0]).toEqual(rows[0]);
    expect(hydrated[512]).toEqual(rows[512]);
    expect(hydrated[1024]).toEqual(rows[1024]);
    expect(openCalls).toBe(1);
    expect(secure.gets).toBeLessThanOrEqual(2);
  }, 15000);

  it('round-trips a large encrypted offline queue with one keystore load', async () => {
    ticks.immediate = true;
    const store = createLocalStore();
    const queue = Array.from({ length: 1_000 }, (_, index) => mutation(`m${index}`));

    await store.writeQueue(queue);
    const read = await store.readQueue();

    expect(read).toHaveLength(queue.length);
    expect(read[0]?.clientMutationId).toBe('m0');
    expect(read[999]?.clientMutationId).toBe('m999');
    expect(secure.gets).toBeLessThanOrEqual(2);
  }, 15000);

  it('does not open SQLite when asked to persist no rows', async () => {
    const store = createLocalStore();

    await store.putRows([]);

    expect(openCalls).toBe(0);
    expect(database.statements).toEqual([]);
  });

  it('compiles the row upsert once per pull, inside its transaction, and finalises it', async () => {
    const store = createLocalStore();
    await store.ready();
    const before = database.prepared;
    const rows = Array.from({ length: 50 }, (_, index) => ({
      table: 'expenses',
      id: `e${index}`,
      groupId: 'g1',
      seq: index + 1,
      row: { id: `e${index}` },
    }));

    await store.putRows(rows as never);

    expect(database.prepared - before).toBe(1);
    expect(database.finalized).toBe(database.prepared);
    expect(database.mirrorRows.size).toBe(50);
    const tail = database.statements.slice(-52);
    expect(tail[0]).toBe('BEGIN');
    expect(tail.filter((s) => s === 'INSERT INTO mirror_rows')).toHaveLength(50);
    expect(tail[51]).toBe('COMMIT');
  });

  it('writes nothing when a row cannot be sealed mid-pull (sealing happens before BEGIN)', async () => {
    const store = createLocalStore();
    await store.ready();
    const rows = [
      { table: 'expenses', id: 'ok', groupId: 'g1', seq: 1, row: { id: 'ok' } },
      // JSON.stringify throws on a BigInt, part-way through the loop.
      { table: 'expenses', id: 'bad', groupId: 'g1', seq: 2, row: { id: 'bad', n: 1n } },
    ];

    await expect(store.putRows(rows as never)).rejects.toThrow();

    expect(database.finalized).toBe(database.prepared);
    expect(database.statements.at(-1)).not.toBe('COMMIT');
    expect(database.mirrorRows.has('expenses:ok')).toBe(false);
  });
});

describe('at-rest encryption', () => {
  it('stores json as ciphertext, not plaintext', async () => {
    const store = createLocalStore();
    await store.putRows([
      { table: 'expenses', id: 'e1', groupId: 'g1', seq: 1, row: { id: 'e1', amount: '100' } },
    ] as never);
    await store.writeQueue([mutation('a')]);
    await store.writeDraft('d1', { secret: 'lunch with Sam' });

    const rowJson = database.mirrorRows.get('expenses:e1')?.json ?? '';
    const queueJson = database.pendingMutations.get('a')?.json ?? '';
    const draftJson = database.drafts.get('d1')?.json ?? '';

    // Sealed (versioned) and free of the underlying plaintext.
    for (const stored of [rowJson, queueJson, draftJson]) {
      expect(stored.startsWith('v1:')).toBe(true);
    }
    expect(rowJson).not.toContain('100');
    expect(draftJson).not.toContain('lunch with Sam');

    // ...and still reads back to the original values.
    expect(await store.readRows()).toEqual([
      { table: 'expenses', id: 'e1', groupId: 'g1', seq: 1, row: { id: 'e1', amount: '100' } },
    ]);
    expect(await store.readDraft('d1')).toEqual({ secret: 'lunch with Sam' });
  });

  it('seals pre-encryption plaintext once, on open', async () => {
    // A database written before encryption existed: rows are plain JSON and the
    // schema version is behind.
    database.userVersion = 0;
    database.mirrorRows.set('expenses:e1', {
      table_name: 'expenses',
      id: 'e1',
      group_id: 'g1',
      seq: 1,
      json: JSON.stringify({ id: 'e1', amount: '100' }),
    });
    database.drafts.set('d1', {
      key: 'd1',
      json: JSON.stringify({ note: 'legacy' }),
      saved_at: '2026-01-01T00:00:00.000Z',
    });

    const store = createLocalStore();
    await store.ready();

    // Migrated in place: now sealed, version bumped, WAL flushed.
    expect(database.mirrorRows.get('expenses:e1')?.json.startsWith('v1:')).toBe(true);
    expect(database.drafts.get('d1')?.json.startsWith('v1:')).toBe(true);
    expect(database.userVersion).toBe(4);
    expect(database.statements).toContain('PRAGMA wal_checkpoint(TRUNCATE)');

    // And the seeded plaintext still reads correctly through the decrypt path.
    expect(await store.readRows()).toEqual([
      { table: 'expenses', id: 'e1', groupId: 'g1', seq: 1, row: { id: 'e1', amount: '100' } },
    ]);
    expect(await store.readDraft('d1')).toEqual({ note: 'legacy' });
  });

  it('re-pulls everything once when the pull learned new columns, keeping rows and unsent work', async () => {
    // An install from before the pull carried `fx`: already sealed (v1), with
    // cursors that would only ever hand back what changed since.
    database.userVersion = 1;
    database.cursors.set('g1', 42);
    database.cursors.set('g2', 7);
    database.mirrorRows.set('expenses:e1', {
      table_name: 'expenses',
      id: 'e1',
      group_id: 'g1',
      seq: 1,
      json: JSON.stringify({ id: 'e1', amount: '100' }),
    });
    database.pendingMutations.set('m1', {
      client_mutation_id: 'm1',
      seq: 1,
      json: JSON.stringify({ clientMutationId: 'm1' }),
    });
    database.drafts.set('d1', {
      key: 'd1',
      json: JSON.stringify({ note: 'unsent' }),
      saved_at: '2026-01-01T00:00:00.000Z',
    });

    const store = createLocalStore();
    await store.ready();

    expect(database.userVersion).toBe(4);
    // Cursors gone, so the next pull starts from the beginning of every group...
    expect(await store.readCursors()).toEqual({});
    // ...but the screens keep their rows meanwhile, and nothing unsent moves.
    expect(database.mirrorRows.has('expenses:e1')).toBe(true);
    expect(database.pendingMutations.has('m1')).toBe(true);
    expect(database.drafts.has('d1')).toBe(true);

    // Once, not on every open.
    database.cursors.set('g1', 43);
    await createLocalStore().ready();
    expect(database.cursors.get('g1')).toBe(43);
  });

  /**
   * The scenario this whole section exists for.
   *
   * An Android backup/restore carries the app's SQLite file but not its Keystore
   * entry, so the new device mints a fresh DEK and every sealed row fails its
   * AEAD tag. This used to wipe the database — including `pending_mutations`,
   * where an expense entered on a plane is the only copy in the world. Nothing
   * is deleted for a read failure now.
   */
  describe('a key the database no longer has', () => {
    const DEK = 'waves.mirror.dek.v1';

    const seed = async (store: ReturnType<typeof createLocalStore>) => {
      await store.putRows([
        { table: 'expenses', id: 'e1', groupId: 'g1', seq: 1, row: { id: 'e1' } },
      ] as never);
      await store.writeCursors({ g1: 1 });
      await store.writeQueue([mutation('a'), mutation('b')]);
      await store.writeDraft('d1', { secret: 'draft' });
    };

    it('reads what it can and destroys nothing', async () => {
      const store = createLocalStore();
      await seed(store);

      // The DB traveled; the device-only DEK did not.
      await destroyKey();
      const deletesBefore = secure.deletes.filter((key) => key === DEK).length;

      // Unreadable, so absent from the read...
      expect(await store.readRows()).toEqual([]);
      expect(await store.readQueue()).toEqual([]);
      expect(await store.readDraft('d1')).toBeNull();
      expect(await store.listDrafts()).toEqual([]);
      // ...but every byte is still on disk, and the key was not thrown away.
      expect(database.mirrorRows.size).toBe(1);
      expect(database.pendingMutations.size).toBe(2);
      expect(database.drafts.size).toBe(1);
      expect(secure.deletes.filter((key) => key === DEK).length).toBe(deletesBefore);
      // The unreadable row's group loses its cursor so the next pull refetches it.
      expect(await store.readCursors()).toEqual({});

      // Reported once per table, not once per row: a cold start walks the whole
      // mirror and a lost key would otherwise be thousands of identical events.
      // This is the first failing read in the file, so these are all of them.
      expect(reports.map((entry) => entry.where.replace(/\[.*$/, '')).sort()).toEqual([
        'sync.quarantine.drafts',
        'sync.quarantine.mirror_rows',
        'sync.quarantine.pending_mutations',
      ]);
      const seen = reports.length;
      await store.readRows();
      await store.readQueue();
      await store.listDrafts();
      expect(reports).toHaveLength(seen);
    });

    it('keeps the unreadable queue rows through the next queue write', async () => {
      const store = createLocalStore();
      await seed(store);
      await destroyKey();

      // Hydration reads the queue (finding nothing it can open), then the app
      // carries on and queues something new. The rewrite must not finish what
      // the old wipe started.
      expect(await store.readQueue()).toEqual([]);
      await store.writeQueue([mutation('c')]);

      expect([...database.pendingMutations.keys()].sort()).toEqual(['a', 'b', 'c']);
      expect((await store.readQueue()).map((entry) => entry.clientMutationId)).toEqual(['c']);
    });

    it('keeps them through forgetGroup too', async () => {
      const store = createLocalStore();
      await seed(store);
      await destroyKey();
      await store.readQueue();

      await store.forgetGroup('g1', []);

      expect([...database.pendingMutations.keys()].sort()).toEqual(['a', 'b']);
    });

    it('still wipes everything on sign-out', async () => {
      const store = createLocalStore();
      await seed(store);
      await destroyKey();
      await store.readQueue();
      const deletesBefore = secure.deletes.filter((key) => key === DEK).length;

      // Quarantine protects a lost key, not a departing account: an unreadable
      // row is still this person's data on a phone somebody else is about to use.
      await store.reset();

      expect(database.pendingMutations.size).toBe(0);
      expect(database.mirrorRows.size).toBe(0);
      expect(database.drafts.size).toBe(0);
      expect(secure.deletes.filter((key) => key === DEK).length).toBe(deletesBefore + 1);
    });
  });

  it('drops only the row it cannot open, not its neighbours', async () => {
    const store = createLocalStore();
    await store.putRows([
      { table: 'expenses', id: 'e1', groupId: 'g1', seq: 1, row: { id: 'e1', amount: '100' } },
      { table: 'expenses', id: 'e2', groupId: 'g1', seq: 2, row: { id: 'e2', amount: '200' } },
    ] as never);
    await store.writeQueue([mutation('a'), mutation('b')]);
    await store.writeDraft('good', { amount: 1 });
    await store.writeDraft('bad', { amount: 2 });

    // Corrupt exactly one row of each encrypted table — a truncated ciphertext
    // fails the AEAD tag the same way a wrong key does.
    const corrupt = (value: string) => `${value.slice(0, value.length - 8)}AAAAAAAA`;
    const row = database.mirrorRows.get('expenses:e2');
    if (row) row.json = corrupt(row.json);
    const queued = database.pendingMutations.get('a');
    if (queued) queued.json = corrupt(queued.json);
    const draft = database.drafts.get('bad');
    if (draft) draft.json = corrupt(draft.json);

    expect((await store.readRows()).map((entry) => entry.id)).toEqual(['e1']);
    expect((await store.readQueue()).map((entry) => entry.clientMutationId)).toEqual(['b']);
    expect((await store.listDrafts()).map((entry) => entry.key)).toEqual(['good']);
    expect(await store.readDraft('good')).toEqual({ amount: 1 });
    expect(await store.readDraft('bad')).toBeNull();
    // And the corrupt queue row is still there, not swept up by the rewrite.
    await store.writeQueue([mutation('b')]);
    expect([...database.pendingMutations.keys()].sort()).toEqual(['a', 'b']);
  });

  it('drops the cursor of a group with an unreadable row so the next pull refetches it', async () => {
    const store = createLocalStore();
    await store.putRows([
      { table: 'expenses', id: 'e1', groupId: 'g1', seq: 1, row: { id: 'e1', amount: '100' } },
      { table: 'expenses', id: 'e2', groupId: 'g2', seq: 2, row: { id: 'e2', amount: '200' } },
    ] as never);
    await store.writeCursors({ g1: 5, g2: 7 });
    const row = database.mirrorRows.get('expenses:e1');
    if (row) row.json = `${row.json.slice(0, row.json.length - 8)}AAAAAAAA`;

    // Same order the engine asks in: rows first, cursors queued right behind.
    const [rows, cursors] = await Promise.all([store.readRows(), store.readCursors()]);
    expect(rows.map((entry) => entry.id)).toEqual(['e2']);
    expect(cursors).toEqual({ g2: 7 });
  });

  it('reads home rows and deferred rows as two disjoint scopes', async () => {
    const store = createLocalStore();
    await store.putRows([
      { table: 'expenses', id: 'e1', groupId: 'g1', seq: 1, row: { id: 'e1' } },
      { table: 'company_attendance', id: 'c1', groupId: 'g1', seq: 2, row: { id: 'c1' } },
      { table: 'activity_log', id: 'a1', groupId: 'g1', seq: 3, row: { id: 'a1' } },
    ] as never);
    expect((await store.readRows('home')).map((r) => r.id)).toEqual(['e1']);
    expect((await store.readRows('deferred')).map((r) => r.id).sort()).toEqual(['a1', 'c1']);
    expect((await store.readRows()).length).toBe(3);
  });

  it('reads an empty store as no rows, without touching cursors', async () => {
    const store = createLocalStore();
    await store.writeCursors({ g1: 3 });
    expect(await store.readRows()).toEqual([]);
    expect(await store.readCursors()).toEqual({ g1: 3 });
  });

  it('drops the cursor of every damaged group and only those', async () => {
    const store = createLocalStore();
    await store.putRows([
      { table: 'expenses', id: 'e1', groupId: 'g1', seq: 1, row: { id: 'e1' } },
      { table: 'expenses', id: 'e2', groupId: 'g2', seq: 2, row: { id: 'e2' } },
      { table: 'expenses', id: 'e3', groupId: 'g3', seq: 3, row: { id: 'e3' } },
      { table: 'expenses', id: 'e4', groupId: 'g1', seq: 4, row: { id: 'e4' } },
    ] as never);
    await store.writeCursors({ g1: 4, g2: 2, g3: 3 });
    for (const key of ['expenses:e1', 'expenses:e2']) {
      const row = database.mirrorRows.get(key);
      if (row) row.json = `${row.json.slice(0, row.json.length - 8)}AAAAAAAA`;
    }
    const [rows, cursors] = await Promise.all([store.readRows(), store.readCursors()]);
    expect(rows.map((r) => r.id).sort()).toEqual(['e3', 'e4']);
    // g1 loses its cursor even though e4 in it was readable: a pull from seq 0
    // is the only way to get e1 back.
    expect(cursors).toEqual({ g3: 3 });
  });

  it('resets the cursor when only a deferred-scope row is damaged', async () => {
    const store = createLocalStore();
    await store.putRows([
      { table: 'expenses', id: 'e1', groupId: 'g1', seq: 1, row: { id: 'e1' } },
      { table: 'company_attendance', id: 'c1', groupId: 'g1', seq: 2, row: { id: 'c1' } },
    ] as never);
    await store.writeCursors({ g1: 2 });
    const row = database.mirrorRows.get('company_attendance:c1');
    if (row) row.json = `${row.json.slice(0, row.json.length - 8)}AAAAAAAA`;
    // The home read sees nothing wrong and leaves the cursor alone...
    expect((await store.readRows('home')).map((r) => r.id)).toEqual(['e1']);
    expect(await store.readCursors()).toEqual({ g1: 2 });
    // ...the deferred read finds the damage and resets it.
    expect(await store.readRows('deferred')).toEqual([]);
    expect(await store.readCursors()).toEqual({});
  });

  it('still hydrates the readable rows when the cursor reset itself fails', async () => {
    const store = createLocalStore();
    await store.putRows([
      { table: 'expenses', id: 'e1', groupId: 'g1', seq: 1, row: { id: 'e1' } },
      { table: 'expenses', id: 'e2', groupId: 'g2', seq: 2, row: { id: 'e2' } },
    ] as never);
    await store.writeCursors({ g1: 1, g2: 2 });
    const row = database.mirrorRows.get('expenses:e1');
    if (row) row.json = `${row.json.slice(0, row.json.length - 8)}AAAAAAAA`;
    database.failCursorDelete = true;
    expect((await store.readRows()).map((r) => r.id)).toEqual(['e2']);
    expect(reports.some((r) => r.where === 'sync.quarantine.cursor_reset')).toBe(true);
    database.failCursorDelete = false;
    expect(await store.readCursors()).toEqual({ g1: 1, g2: 2 });
  });

  it('destroys the key on reset (crypto-erase)', async () => {
    const DEK = 'waves.mirror.dek.v1';
    const store = createLocalStore();
    await store.putRows([
      { table: 'expenses', id: 'e1', groupId: 'g1', seq: 1, row: { id: 'e1' } },
    ] as never);

    const deletesBefore = secure.deletes.filter((key) => key === DEK).length;
    await store.reset();

    // reset() actually removes the encryption key (not just the rows), so a
    // no-op destroyKey would fail this rather than silently pass.
    expect(secure.deletes.filter((key) => key === DEK).length).toBe(deletesBefore + 1);

    // A fresh write after reset still works — the store transparently mints a
    // new key — and the data is gone.
    await store.putRows([
      { table: 'expenses', id: 'e2', groupId: 'g1', seq: 1, row: { id: 'e2' } },
    ] as never);
    expect(await store.readRows()).toEqual([
      { table: 'expenses', id: 'e2', groupId: 'g1', seq: 1, row: { id: 'e2' } },
    ]);
  });

  it('refuses plaintext planted after the migration, without crashing', async () => {
    // Already migrated (user_version current), so every legitimate value is
    // sealed. A row written straight into the file carries no tag: it must read
    // as corrupt, never as ledger data.
    const store = createLocalStore();
    await store.ready();
    await store.putRows([
      { table: 'expenses', id: 'e1', groupId: 'g1', seq: 1, row: { id: 'e1' } },
    ] as never);
    await store.writeQueue([mutation('real')]);

    database.mirrorRows.set('expenses:planted', {
      table_name: 'expenses',
      id: 'planted',
      group_id: 'g1',
      seq: 2,
      json: JSON.stringify({ id: 'planted', amount: '999999' }),
    });
    database.pendingMutations.set('planted', {
      client_mutation_id: 'planted',
      seq: 2,
      json: JSON.stringify({ ...mutation('planted'), seq: 2 }),
    });
    database.drafts.set('planted', {
      key: 'planted',
      json: JSON.stringify({ note: 'planted' }),
      saved_at: '2026-01-01T00:00:00.000Z',
    });

    expect(await store.readRows()).toEqual([
      { table: 'expenses', id: 'e1', groupId: 'g1', seq: 1, row: { id: 'e1' } },
    ]);
    expect((await store.readQueue()).map((entry) => entry.clientMutationId)).toEqual(['real']);
    expect(await store.readDraft('planted')).toBeNull();
    expect(await store.listDrafts()).toEqual([]);
    // Not replayed, and not re-sealed into something that would later read as real.
    expect(database.mirrorRows.get('expenses:planted')?.json.startsWith('v1:')).toBe(false);
  });
});

describe('the couple e2ee tables', () => {
  const state = {
    id: 'p1',
    kind: 'property',
    createdBy: 'me',
    fields: { name: ['Flat', '1:0:dev'], rent: [{ big: 1n }, '1:0:dev'] },
  } as const;
  const record = { groupId: 'g1', id: 'p1', kind: 'property', state } as never;
  const outbox = { id: 'm1', groupId: 'g1', msg: { n: 5n }, createdAt: '2027-01-01T00:00:00Z' };

  async function seeded() {
    const store = createLocalStore();
    await store.writeE2eeRecords([record], [outbox]);
    return store;
  }

  beforeEach(() => {
    secure.keystore.clear();
  });

  it('round-trips records and the outbox through sealed json, bigints included', async () => {
    const store = await seeded();
    const [stored] = [...database.e2eeRecords.values()];
    expect(stored!.json.startsWith('v1:')).toBe(true);
    expect(stored!.json).not.toContain('Flat');
    expect(await store.readE2eeRecords()).toEqual([record]);
    expect(await store.readE2eeOutbox()).toEqual([outbox]);
  });

  it('writes records and outbox in one transaction', async () => {
    database.statements.length = 0;
    await seeded();
    expect(database.statements.filter((s) => s === 'BEGIN')).toHaveLength(1);
  });

  it('survives forgetGroup, reset and retainUnsent', async () => {
    const store = await seeded();
    await store.forgetGroup('g1', []);
    await store.retainUnsent('owner', '2027-01-01T00:00:00Z');
    await store.reset();
    expect(await store.readE2eeRecords()).toEqual([record]);
    expect(await store.readE2eeOutbox()).toEqual([outbox]);
    expect(database.e2eeRecords.size).toBe(1);
    expect(database.e2eeOutbox.size).toBe(1);
  });

  it('is cleared, with its own key, by wipeE2ee only', async () => {
    const store = await seeded();
    await store.wipeE2ee();
    expect(database.e2eeRecords.size).toBe(0);
    expect(database.e2eeOutbox.size).toBe(0);
    expect(secure.keystore.has('waves.e2ee.dek.v1')).toBe(false);
  });
});
