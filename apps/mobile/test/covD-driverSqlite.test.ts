/**
 * The native local store against a real SQLite engine (node:sqlite standing in
 * for expo-sqlite's async API) with the real at-rest cipher. Covers the couple
 * e2ee tables end to end: counters, pending ops (and quarantine of unreadable
 * rows), outbox updates, group replacement and wipe, plus the schema migrations.
 */
import { DatabaseSync } from 'node:sqlite';

import { beforeEach, describe, expect, it, vi } from 'vitest';

type P = (string | number | null)[];
const flat = (args: unknown[]): P =>
  (args.length === 1 && Array.isArray(args[0]) ? args[0] : args) as P;

class NodeDb {
  readonly db = new DatabaseSync(':memory:');
  async execAsync(sql: string) {
    this.db.exec(sql);
  }
  async runAsync(sql: string, ...args: unknown[]) {
    const r = this.db.prepare(sql).run(...flat(args));
    return { changes: Number(r.changes), lastInsertRowId: Number(r.lastInsertRowid) };
  }
  async getFirstAsync<T>(sql: string, ...args: unknown[]) {
    return (this.db.prepare(sql).get(...flat(args)) ?? null) as T | null;
  }
  async getAllAsync<T>(sql: string, ...args: unknown[]) {
    return this.db.prepare(sql).all(...flat(args)) as T[];
  }
  async prepareAsync(sql: string) {
    const st = this.db.prepare(sql);
    return {
      executeAsync: async (...args: unknown[]) => {
        st.run(...flat(args));
        return { getAllAsync: async () => [], getFirstAsync: async () => null };
      },
      finalizeAsync: async () => undefined,
    };
  }
  async withTransactionAsync(fn: () => Promise<void>) {
    this.db.exec('BEGIN');
    try {
      await fn();
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }
  async withExclusiveTransactionAsync(fn: (t: NodeDb) => Promise<void>) {
    return this.withTransactionAsync(() => fn(this));
  }
}

const h = vi.hoisted(() => ({
  db: null as unknown as NodeDb,
  secure: new Map<string, string>(),
  report: vi.fn(),
}));
vi.mock('expo-sqlite', () => ({ openDatabaseAsync: async () => h.db }));
vi.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'afu',
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'wu',
  getItemAsync: async (k: string) => h.secure.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => void h.secure.set(k, v),
  deleteItemAsync: async (k: string) => void h.secure.delete(k),
}));
vi.mock('expo-crypto', () => ({
  getRandomBytes: (n: number) => globalThis.crypto.getRandomValues(new Uint8Array(n)),
}));
vi.mock('@/lib/observability', () => ({ reportHandled: h.report }));
vi.mock('@/lib/startupMarks', () => ({ startupMark: vi.fn() }));
vi.mock('@/sync/legacyDatabase', () => ({
  DATABASE_NAME: 'waves.db',
  migrateLegacyDatabaseFile: vi.fn(async () => undefined),
}));

async function fresh() {
  vi.resetModules();
  h.db = new NodeDb();
  const { createLocalStore } = await import('../src/sync/driver');
  return createLocalStore();
}

const rec = (groupId: string, id: string, v: string) => ({
  groupId,
  id,
  kind: 'rental',
  state: { fields: { name: [v, '1700:0:a'] }, deleted: null } as never,
});

vi.setConfig({ testTimeout: 90_000 });

beforeEach(() => {
  h.secure.clear();
  h.report.mockClear();
});

describe('e2ee counters', () => {
  it('round-trip sealed, and an unreadable row fails closed', async () => {
    const store = await fresh();
    await store.writeE2eeCounters([]);
    await store.writeE2eeCounters([{ groupId: 'g', deviceId: 'd1', max: 7, seen: [5, 7] }]);
    await store.writeE2eeCounters([{ groupId: 'g', deviceId: 'd1', max: 9, seen: [9] }]);
    const raw = h.db.db.prepare('SELECT json FROM e2ee_counters').all() as { json: string }[];
    expect(raw).toHaveLength(1);
    expect(raw[0]!.json).not.toContain('seen');
    expect(await store.readE2eeCounters()).toEqual([
      { groupId: 'g', deviceId: 'd1', max: 9, seen: [9] },
    ]);
    // Ciphertext moved to a different device's row: the AAD refuses it.
    h.db.db
      .prepare('INSERT INTO e2ee_counters (group_id, device_id, json) VALUES (?, ?, ?)')
      .run('g', 'd2', raw[0]!.json);
    const out = await store.readE2eeCounters();
    expect(out.find((c) => c.deviceId === 'd2')).toEqual({
      groupId: 'g',
      deviceId: 'd2',
      max: Number.MAX_SAFE_INTEGER,
      seen: [],
    });
  });
});

describe('e2ee records, outbox and pending', () => {
  it('writes everything in one go and reads it back; copied ciphertext is quarantined', async () => {
    const store = await fresh();
    await store.writeE2eeRecords([]); // nothing to do
    const ops = [{ op: 1 }] as never[];
    await store.writeE2eeRecords(
      [rec('g1', 'r1', 'Flat')],
      [{ id: 'o1', groupId: 'g1', msg: { hello: 1 } as never, createdAt: '2024-01-01' }],
      [{ groupId: 'g1', deviceId: 'd', max: 1, seen: [1] }],
      [['g1', ops]],
    );
    expect(await store.readE2eeRecords()).toEqual([rec('g1', 'r1', 'Flat')]);
    expect(await store.readE2eeOutbox()).toEqual([
      { id: 'o1', groupId: 'g1', msg: { hello: 1 }, createdAt: '2024-01-01' },
    ]);
    expect(await store.readE2eePending()).toEqual([['g1', ops]]);
    expect(await store.readE2eeCounters()).toHaveLength(1);

    // Update the outbox message in place.
    await store.updateE2eeOutbox({
      id: 'o1',
      groupId: 'g1',
      msg: { hello: 2 } as never,
      createdAt: '2024-01-01',
    });
    expect((await store.readE2eeOutbox())[0]!.msg).toEqual({ hello: 2 });

    // A ciphertext copied to another row fails to open and is skipped (and reported).
    const r = h.db.db.prepare('SELECT json FROM e2ee_records').get() as { json: string };
    h.db.db
      .prepare('INSERT INTO e2ee_records (group_id, id, kind, json) VALUES (?, ?, ?, ?)')
      .run('g1', 'r2', 'rental', r.json);
    const o = h.db.db.prepare('SELECT msg_json FROM e2ee_outbox').get() as { msg_json: string };
    h.db.db
      .prepare('INSERT INTO e2ee_outbox (id, group_id, msg_json, created_at) VALUES (?, ?, ?, ?)')
      .run('o2', 'g1', o.msg_json, '2024-01-02');
    expect((await store.readE2eeRecords()).map((x) => x.id)).toEqual(['r1']);
    expect((await store.readE2eeOutbox()).map((x) => x.id)).toEqual(['o1']);
    expect(h.report).toHaveBeenCalled();

    await store.deleteE2eeOutbox([]);
    await store.deleteE2eeOutbox(['o1', 'o2']);
    expect(await store.readE2eeOutbox()).toEqual([]);
  });

  it('sets an unreadable pending row aside rather than overwriting it', async () => {
    const store = await fresh();
    await store.writeE2eePending('g1', [{ a: 1 }] as never[]);
    const good = h.db.db.prepare('SELECT json FROM e2ee_pending').get() as { json: string };
    // Plant g1's ciphertext under g2: it cannot open there.
    h.db.db.prepare('INSERT INTO e2ee_pending (group_id, json) VALUES (?, ?)').run('g2', good.json);
    expect(await store.readE2eePending()).toEqual([['g1', [{ a: 1 }]]]);

    await store.writeE2eePending('g2', [{ b: 2 }] as never[]);
    const rows = h.db.db.prepare('SELECT group_id FROM e2ee_pending ORDER BY group_id').all() as {
      group_id: string;
    }[];
    expect(rows.map((x) => x.group_id).filter((g) => g !== 'g1' && g !== 'g2')).toHaveLength(1);
    // The set-aside row is not replayed.
    expect(await store.readE2eePending()).toEqual([
      ['g1', [{ a: 1 }]],
      ['g2', [{ b: 2 }]],
    ]);
    // Empty pending deletes the row.
    await store.writeE2eePending('g2', []);
    expect((await store.readE2eePending()).map(([g]) => g)).toEqual(['g1']);

    // The same through writeE2eeRecords' pending argument.
    h.db.db.prepare('INSERT INTO e2ee_pending (group_id, json) VALUES (?, ?)').run('g3', good.json);
    await store.writeE2eeRecords([], [], [], [['g3', []]]);
    await store.writeE2eeRecords([], [], [], [['g1', [{ c: 3 }] as never[]]]);
    expect(await store.readE2eePending()).toEqual([['g1', [{ c: 3 }]]]);
  });

  it('replaces one group and wipes everything with its key', async () => {
    const store = await fresh();
    await store.writeE2eeRecords(
      [rec('g1', 'r1', 'A'), rec('g2', 'r2', 'B')],
      [{ id: 'o1', groupId: 'g1', msg: {} as never, createdAt: 'x' }],
      [],
      [['g1', [{ p: 1 }] as never[]]],
    );
    await store.replaceE2eeGroup('g1', [rec('g1', 'r9', 'Kept')]);
    expect((await store.readE2eeRecords()).map((x) => x.id).sort()).toEqual(['r2', 'r9']);
    expect(await store.readE2eeOutbox()).toEqual([]);
    expect(await store.readE2eePending()).toEqual([]);
    expect(h.secure.size).toBeGreaterThan(0);
    const keysBefore = [...h.secure.keys()];
    await store.wipeE2ee();
    expect(await store.readE2eeRecords()).toEqual([]);
    expect(await store.readE2eeCounters()).toEqual([]);
    expect([...h.secure.keys()].length).toBeLessThanOrEqual(keysBefore.length);
  });
});

describe('migrations', () => {
  it('seals plaintext from an old install, resets cursors and drops v3 meta rows', async () => {
    vi.resetModules();
    h.db = new NodeDb();
    const { createLocalStore } = await import('../src/sync/driver');
    // Create the schema at version 0 with plaintext rows, as an old install left it.
    const store0 = createLocalStore();
    await store0.ready();
    h.db.db.exec('PRAGMA user_version = 0');
    h.db.db
      .prepare(
        'INSERT INTO mirror_rows (table_name, id, group_id, seq, json) VALUES (?, ?, ?, ?, ?)',
      )
      .run('groups', 'g1', 'g1', 1, JSON.stringify({ id: 'g1', name: 'Old' }));
    h.db.db
      .prepare('INSERT INTO drafts (key, json, saved_at) VALUES (?, ?, ?)')
      .run('capture', JSON.stringify({ amount: 5 }), '2024');
    h.db.db.prepare('INSERT INTO sync_cursors (group_id, seq) VALUES (?, ?)').run('g1', 9);
    h.db.db
      .prepare('INSERT INTO e2ee_records (group_id, id, kind, json) VALUES (?, ?, ?, ?)')
      .run('g1', '__meta:pending', 'meta', 'x');

    vi.resetModules();
    const { createLocalStore: again } = await import('../src/sync/driver');
    const store = again();
    await store.ready();
    const mirror = h.db.db.prepare('SELECT json FROM mirror_rows').get() as { json: string };
    expect(mirror.json).not.toContain('Old');
    expect(h.db.db.prepare('SELECT COUNT(*) AS n FROM sync_cursors').get()).toEqual({ n: 0 });
    expect(h.db.db.prepare('SELECT COUNT(*) AS n FROM e2ee_records').get()).toEqual({ n: 0 });
    expect(h.db.db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 4 });
    expect((await store.listDrafts()).map((d) => d.value)).toEqual([{ amount: 5 }]);
  });
});
