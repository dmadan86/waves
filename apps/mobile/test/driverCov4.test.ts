import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createLocalStore } from '../src/sync/driver';

const db = vi.hoisted(() => ({
  execAsync: vi.fn(),
  runAsync: vi.fn(),
  getFirstAsync: vi.fn(),
  getAllAsync: vi.fn(),
  withExclusiveTransactionAsync: vi.fn(),
}));
const sqlite = vi.hoisted(() => ({ openDatabaseAsync: vi.fn(async () => db) }));
vi.mock('expo-sqlite', () => sqlite);
vi.mock('@waves/core', () => ({ e2ee: {}, SyncTable: {} }));
vi.mock('@/lib/observability', () => ({ reportHandled: vi.fn() }));
vi.mock('@/lib/startupMarks', () => ({ startupMark: vi.fn() }));
vi.mock('@/sync/deferredTables', () => ({ DEFERRED_TABLES: [] }));
vi.mock('@/sync/hydrateChunk', () => ({
  mapYielding: async (items: unknown[], fn: (v: unknown) => unknown) => Promise.all(items.map(fn)),
}));
vi.mock('@/sync/legacyDatabase', () => ({
  DATABASE_NAME: 'waves.db',
  migrateLegacyDatabaseFile: vi.fn(async () => undefined),
}));
vi.mock('@/sync/rowCipher', () => ({
  loadKey: vi.fn(async () => new Uint8Array([1])),
  encryptWith: (_k: unknown, v: string) => `sealed:${v}`,
  decryptWith: (_k: unknown, v: string) => v.replace('sealed:', ''),
  sealRow: async (_s: unknown, v: string) => `sealed:${v}`,
  sealRows: async (_s: unknown, items: { plain: string }[]) =>
    items.map((i) => `sealed:${i.plain}`),
  openRow: async (_s: unknown, v: string) => v.replace('sealed:', ''),
  openRows: async (_s: unknown, items: { stored: string }[]) =>
    items.map((i) => i.stored.replace('sealed:', '')),
  v2Available: async () => false,
  WRITE_V2: false,
}));

describe('SQLite local store open lifecycle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.execAsync.mockResolvedValue(undefined);
    db.runAsync.mockResolvedValue(undefined);
    db.getFirstAsync.mockResolvedValue({ user_version: 4 });
  });
  it('runs the schema and opens one shared database for concurrent callers', async () => {
    const store = createLocalStore();
    await Promise.all([store.ready(), store.ready(), store.ready()]);
    expect(sqlite.openDatabaseAsync).toHaveBeenCalledTimes(1);
    expect(db.execAsync).toHaveBeenCalledTimes(1);
    expect(db.execAsync.mock.calls[0]?.[0]).toContain('CREATE TABLE IF NOT EXISTS mirror_rows');
    expect(db.getFirstAsync).toHaveBeenCalledWith('PRAGMA user_version');
  });
  it('retries after database opening fails', async () => {
    sqlite.openDatabaseAsync.mockRejectedValueOnce(new Error('busy'));
    const store = createLocalStore();
    await expect(store.ready()).rejects.toThrow('busy');
    sqlite.openDatabaseAsync.mockResolvedValueOnce(db);
    await expect(store.ready()).resolves.toBeUndefined();
    expect(sqlite.openDatabaseAsync).toHaveBeenCalledTimes(2);
  });
  it('round-trips encrypted drafts through the store interface', async () => {
    const drafts: { key: string; json: string; saved_at: string }[] = [];
    db.runAsync.mockImplementation(async (sql: string, args?: unknown[]) => {
      if (sql.includes('INSERT INTO drafts'))
        drafts.push({
          key: String(args?.[0]),
          json: String(args?.[1]),
          saved_at: String(args?.[2]),
        });
    });
    db.getAllAsync.mockImplementation(async () => drafts);
    const store = createLocalStore();
    await store.writeDraft('capture', { amount: 123, note: 'Lunch' });
    expect(drafts[0]?.json).toContain('sealed:');
    await expect(store.listDrafts()).resolves.toMatchObject([
      { key: 'capture', value: { amount: 123, note: 'Lunch' } },
    ]);
    await store.clearDraft('capture');
    expect(db.runAsync).toHaveBeenCalledWith('DELETE FROM drafts WHERE key = ?', ['capture']);
  });
});
