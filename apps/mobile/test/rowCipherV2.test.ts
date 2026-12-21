/**
 * Two-phase sealing: v2 (native AES-GCM) next to v1 (JS XChaCha).
 * Native AES is stood in by Node's WebCrypto; the store runs on a real SQLite (node:sqlite).
 */
import { DatabaseSync } from 'node:sqlite';
import { webcrypto } from 'node:crypto';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  keystore: new Map<string, string>(),
  nativeAes: true,
  sqlite: null as unknown,
}));

vi.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'x',
  getItemAsync: async (k: string) => h.keystore.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => void h.keystore.set(k, v),
  deleteItemAsync: async (k: string) => void h.keystore.delete(k),
}));

vi.mock('expo-crypto', async () => {
  const subtle = webcrypto.subtle;
  const b64 = (u: Uint8Array) => Buffer.from(u).toString('base64');
  const un = (s: string) => new Uint8Array(Buffer.from(s, 'base64'));
  const aes = {
    AESEncryptionKey: {
      import: async (s: string) =>
        subtle.importKey('raw', un(s), 'AES-GCM', false, ['encrypt', 'decrypt']),
    },
    AESSealedData: { fromCombined: (c: string) => ({ combined: async () => c }) },
    aesEncryptAsync: async (plain: string, key: CryptoKey, o: { additionalData?: string } = {}) => {
      const iv = webcrypto.getRandomValues(new Uint8Array(12));
      const ct = new Uint8Array(
        await subtle.encrypt(
          {
            name: 'AES-GCM',
            iv,
            additionalData: o.additionalData ? un(o.additionalData) : undefined,
          },
          key,
          un(plain),
        ),
      );
      const all = new Uint8Array(12 + ct.length);
      all.set(iv);
      all.set(ct, 12);
      return { combined: async () => b64(all) };
    },
    aesDecryptAsync: async (
      sealed: { combined(): Promise<string> },
      key: CryptoKey,
      o: { additionalData?: string } = {},
    ) => {
      const all = un(await sealed.combined());
      return new Uint8Array(
        await subtle.decrypt(
          {
            name: 'AES-GCM',
            iv: all.subarray(0, 12),
            additionalData: o.additionalData ? un(o.additionalData) : undefined,
          },
          key,
          all.subarray(12),
        ),
      );
    },
  };
  return {
    getRandomBytes: (n: number) => webcrypto.getRandomValues(new Uint8Array(n)),
    // Present either way; each call throws when "the binary has no native AES".
    AESEncryptionKey: {
      import: async (s: string) =>
        h.nativeAes ? aes.AESEncryptionKey.import(s) : Promise.reject(new Error('no native')),
    },
    AESSealedData: aes.AESSealedData,
    aesEncryptAsync: (...a: Parameters<typeof aes.aesEncryptAsync>) =>
      h.nativeAes ? aes.aesEncryptAsync(...a) : Promise.reject(new Error('no native')),
    aesDecryptAsync: (...a: Parameters<typeof aes.aesDecryptAsync>) =>
      h.nativeAes ? aes.aesDecryptAsync(...a) : Promise.reject(new Error('no native')),
  };
});

vi.mock('expo-sqlite', () => ({
  openDatabaseAsync: async () => {
    const db = new DatabaseSync(':memory:');
    h.sqlite = db;
    const bind = (p?: unknown[]) => (p ?? []) as never[];
    return {
      execAsync: async (s: string) => void db.exec(s),
      runAsync: async (s: string, p?: unknown[]) => void db.prepare(s).run(...bind(p)),
      getAllAsync: async (s: string, p?: unknown[]) => db.prepare(s).all(...bind(p)),
      getFirstAsync: async (s: string, p?: unknown[]) => db.prepare(s).get(...bind(p)) ?? null,
      withTransactionAsync: async (fn: () => Promise<void>) => {
        db.exec('BEGIN');
        try {
          await fn();
          db.exec('COMMIT');
        } catch (e) {
          db.exec('ROLLBACK');
          throw e;
        }
      },
      prepareAsync: async (s: string) => {
        const st = db.prepare(s);
        return {
          executeAsync: async (p: unknown[]) => void st.run(...bind(p)),
          finalizeAsync: async () => {},
        };
      },
    };
  },
}));
vi.mock('@/lib/observability', () => ({ reportHandled: vi.fn() }));
vi.mock('@/lib/startupMarks', () => ({ startupMark: vi.fn() }));
vi.mock('@/sync/deferredTables', () => ({ DEFERRED_TABLES: [] }));
vi.mock('@/sync/legacyDatabase', () => ({
  DATABASE_NAME: 'waves.db',
  migrateLegacyDatabaseFile: vi.fn(async () => undefined),
}));

const load = async () => {
  vi.resetModules();
  const cipher = await import('../src/sync/rowCipher');
  const { createLocalStore } = await import('../src/sync/driver');
  return { cipher, createLocalStore };
};

beforeEach(() => {
  h.keystore.clear();
  h.nativeAes = true;
});

describe('v2 format', () => {
  it('round-trips, still opens v1, and binds the AAD', async () => {
    const { cipher } = await load();
    const v2 = await cipher.sealRow('mirror', 'héllo ☕', 'aad-1', true);
    expect(v2.startsWith('v2:')).toBe(true);
    expect(await cipher.openRow('mirror', v2, 'aad-1')).toBe('héllo ☕');
    await expect(cipher.openRow('mirror', v2, 'aad-2')).rejects.toThrow();
    const v1 = await cipher.sealRow('mirror', 'old', 'a'); // WRITE_V2 is false: v1
    expect(v1.startsWith('v1:')).toBe(true);
    expect(await cipher.openRow('mirror', v1, 'a')).toBe('old');
    const many = await cipher.openRows('mirror', [
      { stored: v2, aad: 'aad-1' },
      { stored: v1, aad: 'wrong' },
      { stored: v1, aad: 'a' },
    ]);
    expect(many[0]).toBe('héllo ☕');
    expect(many[1]).toBeInstanceOf(Error);
    expect(many[2]).toBe('old');
  });

  it('keeps the v2 keys apart from v1 and destroys them with their twins', async () => {
    const { cipher } = await load();
    await cipher.sealRow('mirror', 'x', 'a', true);
    await cipher.sealRow('e2ee', 'x', 'a', true);
    expect(h.keystore.has('waves.mirror.aes.v2')).toBe(true);
    expect(h.keystore.has('waves.e2ee.aes.v2')).toBe(true);
    await cipher.destroyKey();
    expect(h.keystore.has('waves.mirror.aes.v2')).toBe(false);
    expect(h.keystore.has('waves.e2ee.aes.v2')).toBe(true);
    await cipher.destroyE2eeKey();
    expect(h.keystore.has('waves.e2ee.aes.v2')).toBe(false);
  });

  it('falls back to v1 when native AES is missing, and cannot open v2 then', async () => {
    const { cipher } = await load();
    const v2 = await cipher.sealRow('mirror', 'x', 'a', true);
    h.nativeAes = false;
    const { cipher: bare } = await load();
    expect(await bare.v2Available()).toBe(false);
    expect((await bare.sealRow('mirror', 'y', 'a', true)).startsWith('v1:')).toBe(true);
    await expect(bare.openRow('mirror', v2, 'a')).rejects.toThrow();
  });
});

describe('store migration', () => {
  const raw = (table: string, col = 'json') =>
    (h.sqlite as DatabaseSync)
      .prepare(`SELECT ${col} AS j FROM ${table}`)
      .all()
      .map((r) => String((r as { j: string }).j));
  const mutation = (id: string, seq: number) => ({
    clientMutationId: id,
    seq,
    kind: 'expense.create',
    groupId: 'g',
  });

  async function seeded() {
    const { cipher, createLocalStore } = await load();
    const store = createLocalStore();
    await store.ready();
    const rows = Array.from({ length: 7 }, (_, i) => ({
      table: 'expenses',
      id: `e${i}`,
      groupId: 'g',
      seq: i + 1,
      row: { id: `e${i}`, note: `n${i}` },
    }));
    await store.putRows(rows as never);
    await store.writeQueue([mutation('m1', 1), mutation('m2', 2)] as never);
    await store.writeDraft('capture', { note: 'draft' });
    return { cipher, store, rows };
  }

  it('phase 1 writes v1 only, so a v1-only reader (a rollback) opens every row', async () => {
    const { cipher } = await seeded();
    const all = [...raw('mirror_rows'), ...raw('pending_mutations'), ...raw('drafts')];
    expect(all.every((s) => s.startsWith('v1:'))).toBe(true);
    // What an older bundle does: the sync v1 open, with the row's own AAD.
    const key = await cipher.loadKey();
    const rows = (h.sqlite as DatabaseSync)
      .prepare('SELECT table_name, id, group_id, seq, json FROM mirror_rows')
      .all() as Record<string, string>[];
    expect(rows).toHaveLength(7);
    for (const r of rows) {
      const aad = ['mirror_rows', r.table_name, r.id, r.group_id, r.seq].join('\x1f');
      expect(JSON.parse(cipher.decryptWith(key, r.json as string, aad)).id).toBe(r.id);
    }
    expect(h.keystore.has('waves.mirror.aes.v2')).toBe(false);
  });

  it('does nothing until the write format flips', async () => {
    const { store } = await seeded();
    await store.migrateSealing?.();
    expect(raw('mirror_rows').every((s) => s.startsWith('v1:'))).toBe(true);
  });

  it('re-seals everything as v2, idempotently, and every value still reads back', async () => {
    const { store, rows } = await seeded();
    await (store as unknown as { migrateSealing(o: object): Promise<void> }).migrateSealing({
      force: true,
      chunk: 3,
      pause: async () => {},
    });
    for (const t of ['mirror_rows', 'pending_mutations', 'drafts'])
      expect(raw(t).every((s) => s.startsWith('v2:'))).toBe(true);
    const before = raw('mirror_rows').join();
    await (store as unknown as { migrateSealing(o: object): Promise<void> }).migrateSealing({
      force: true,
      pause: async () => {},
    });
    expect(raw('mirror_rows').join()).toBe(before);
    expect((await store.readRows()).map((r) => r.row)).toEqual(
      expect.arrayContaining(rows.map((r) => r.row)),
    );
    expect((await store.readQueue()).map((m) => m.clientMutationId)).toEqual(['m1', 'm2']);
    expect(await store.readDraft('capture')).toEqual({ note: 'draft' });
  });

  it('resumes after a stop part-way: a mix of v1 and v2 reads fine, the rerun finishes', async () => {
    const { store } = await seeded();
    const s = store as unknown as { migrateSealing(o: object): Promise<void> };
    await expect(
      s.migrateSealing({
        force: true,
        chunk: 2,
        pause: async () => {
          throw new Error('killed');
        },
      }),
    ).rejects.toThrow('killed');
    const mixed = raw('mirror_rows');
    expect(mixed.some((x) => x.startsWith('v2:')) && mixed.some((x) => x.startsWith('v1:'))).toBe(
      true,
    );
    expect(await store.readRows()).toHaveLength(7);
    await s.migrateSealing({ force: true, chunk: 2, pause: async () => {} });
    expect(raw('mirror_rows').every((x) => x.startsWith('v2:'))).toBe(true);
    expect(await store.readRows()).toHaveLength(7);
  });
});
