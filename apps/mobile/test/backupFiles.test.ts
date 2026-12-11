/**
 * Photos and documents in the backup: sealed blobs named by hash, uploaded before the body,
 * swept only when unreferenced, and restored additively. Uses the same fake Drive folder as
 * the escrow tests, with an in-memory stand-in for the document folder.
 */

import type { LocalFileInfo, LocalFilesPort } from '../src/lib/backup/files';
import type { DocIndex } from '../src/lib/propertyDocsPure';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const hoisted = vi.hoisted(() => ({
  keystore: new Map<string, string>(),
  folder: new Map<string, { remoteId: string; name: string; content: string }>(),
  /** Every provider call in order, so an ordering claim can be asserted. */
  calls: [] as string[],
  /** When set, the next `put` of this name throws instead of writing. */
  failPut: null as string | null,
  /** When set, `remove` throws. */
  failRemove: false,
  corruptStaging: false,
  failCommit: false,
  beforeCommit: null as (() => Promise<void>) | null,
  beforeUpload: null as (() => Promise<void>) | null,
  /** When set, the next `read` of this remote id throws instead of answering. */
  failRead: null as string | null,
  /** Runs after a `find` / `put` of that name, to stage another phone's write. */
  afterFind: null as ((name: string) => void) | null,
  afterPut: null as ((name: string) => void) | null,
  nextId: 1,
  netType: 'wifi' as string,
}));

vi.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK: 'after-first-unlock',
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'after-first-unlock-this-device-only',
  getItemAsync: async (key: string) => hoisted.keystore.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => {
    hoisted.keystore.set(key, value);
  },
  deleteItemAsync: async (key: string) => {
    hoisted.keystore.delete(key);
  },
}));

vi.mock('expo-crypto', () => ({
  getRandomBytes: (length: number) => {
    const bytes = new Uint8Array(length);
    globalThis.crypto.getRandomValues(bytes);
    return bytes;
  },
}));

vi.mock('expo-network', () => ({
  addNetworkStateListener: () => ({ remove() {} }),
  getNetworkStateAsync: async () => ({ isInternetReachable: true, type: hoisted.netType }),
  NetworkStateType: { WIFI: 'wifi', CELLULAR: 'cellular' },
}));

vi.mock('react-native', () => ({
  Platform: { OS: 'android', select: (o: Record<string, unknown>) => o.android ?? o.default },
}));

vi.mock('expo-web-browser', () => ({ maybeCompleteAuthSession: () => undefined }));
vi.mock('@/lib/observability', () => ({ reportHandled: vi.fn() }));

vi.mock('expo-auth-session', () => ({
  AuthRequest: class {},
  exchangeCodeAsync: async () => ({}),
  makeRedirectUri: () => 'waves://oauthredirect',
  refreshAsync: async () => ({}),
}));

/**
 * A Drive appDataFolder that actually holds files, so the engine's two-file
 * dance can be watched rather than stubbed. Names are the engine's own, which
 * is what makes "the key file is gone" expressible as a test.
 */
vi.mock('@/lib/cloud/providers', () => {
  const provider = {
    id: 'gdrive' as const,
    label: 'Google Drive',
    isConfigured: () => true,
    connect: async () => null,
    ensureValid: async (tokens: unknown) => tokens,
    account: async () => 'someone@example.com',
    async find(_tokens: unknown, name: string) {
      hoisted.calls.push(`find:${name}`);
      const file = hoisted.folder.get(name);
      hoisted.afterFind?.(name);
      return file
        ? { remoteId: file.remoteId, name, size: file.content.length, modifiedAt: null }
        : null;
    },
    async list(_tokens: unknown, prefix: string) {
      return [...hoisted.folder.values()]
        .filter((f) => f.name.startsWith(prefix))
        .map((f) => ({
          remoteId: f.remoteId,
          name: f.name,
          size: f.content.length,
          modifiedAt: null,
        }));
    },
    async put(_tokens: unknown, name: string, content: string, existingId: string | null) {
      hoisted.calls.push(`put:${name}`);
      if (name.endsWith('.pending')) await hoisted.beforeUpload?.();
      if (hoisted.failPut === name || `${hoisted.failPut}.pending` === name)
        throw new Error('drive said no');
      const remoteId = existingId ?? `file-${hoisted.nextId++}`;
      hoisted.folder.set(name, { remoteId, name, content });
      hoisted.afterPut?.(name);
      return { remoteId, name, size: content.length, modifiedAt: null };
    },
    async commit(_tokens: unknown, remoteId: string, name: string) {
      await hoisted.beforeCommit?.();
      if (hoisted.failCommit) throw new Error('Backup commit rejected');
      hoisted.calls.push(`put:${name}`);
      for (const [oldName, file] of hoisted.folder) {
        if (file.remoteId === remoteId) {
          hoisted.folder.delete(oldName);
          hoisted.folder.set(name, { ...file, name });
          return { remoteId, name, size: file.content.length, modifiedAt: null };
        }
      }
      throw new Error('no staging file');
    },
    async read(_tokens: unknown, remoteId: string) {
      hoisted.calls.push(`read:${remoteId}`);
      if (hoisted.failRead === remoteId) throw new Error('drive said 500');
      for (const file of hoisted.folder.values())
        if (file.remoteId === remoteId)
          return hoisted.corruptStaging && file.name.endsWith('.pending')
            ? 'corrupt'
            : file.content;
      throw new Error('no such file');
    },
    async remove(_tokens: unknown, remoteId: string) {
      hoisted.calls.push(`remove:${remoteId}`);
      if (hoisted.failRemove) throw new Error('drive said no');
      for (const [name, file] of hoisted.folder)
        if (file.remoteId === remoteId) hoisted.folder.delete(name);
    },
  };
  return {
    providerFor: () => provider,
    allProviders: () => [provider],
    defaultProviderId: () => 'gdrive',
    restoreOrder: () => ['gdrive'],
  };
});

const AsyncStorage = (await import('@react-native-async-storage/async-storage')).default;
const { saveTokens } = await import('../src/lib/cloud/tokens');
const { runBackup, scanBackup, restoreFiles, backupFileName } =
  await import('../src/lib/backup/engine');
const { buildBody, parseBody, backupAad } = await import('../src/lib/backup/payload');
const { BLOB_PREFIX, blobName, hashBytes, orphanBlobs, filesToRestore, mergeDocIndex } =
  await import('../src/lib/backup/files');
const { loadRecoveryKey, openBackup, parseRecoveryKey } =
  await import('../src/lib/backup/recoveryKey');
const { BackupTier } = await import('../src/lib/backup/tier');
const { SyncNetworkPreference } = await import('../src/lib/syncNetwork');

const OWNER = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa';
const TOKENS = { accessToken: 'at', refreshToken: 'rt', expiresAt: null };
const BLOB = backupFileName(OWNER);
const enc = (text: string) => new TextEncoder().encode(text);

const PHOTO = `personal-photos/${OWNER}/p1.jpg`;
const DOC = 'property-docs/prop1/d1.pdf';

/** An in-memory stand-in for the app's document folder. */
function fakeDisk(initial: Record<string, string> = {}, index: DocIndex = {}) {
  const files = new Map<string, Uint8Array>(Object.entries(initial).map(([p, t]) => [p, enc(t)]));
  let docIndex = index;
  const writes: string[] = [];
  const port: LocalFilesPort = {
    async list() {
      return [...files].map(([path, bytes]): LocalFileInfo => ({
        kind: path.startsWith('personal-photos/') ? 'photo' : 'propertyDoc',
        path,
        size: bytes.length,
      }));
    },
    read: async (path) => files.get(path)!,
    exists: (path) => files.has(path),
    async write(path, bytes) {
      writes.push(path);
      files.set(path, bytes);
    },
    readDocIndex: async () => docIndex,
    writeDocIndex: async (next) => {
      docIndex = next;
    },
  };
  return { port, files, writes, index: () => docIndex };
}

const INDEX: DocIndex = {
  prop1: [{ id: 'd1', name: 'Lease', mime: 'application/pdf', size: 3, slot: 'agreement' }],
};

const row = (id: string) => ({
  id,
  record_kind: 'expense',
  data: { amount: 1 },
  created_at: '2026-09-01T00:00:00.000Z',
  deleted_at: null,
});

const run = (
  port: LocalFilesPort | undefined,
  extra: Partial<Parameters<typeof runBackup>[0]> = {},
) =>
  runBackup({
    ownerId: OWNER,
    records: [row('a')],
    files: port,
    tier: BackupTier.Standard,
    network: SyncNetworkPreference.Both,
    manual: true,
    knownBackupAt: Date.now() + 60_000,
    ...extra,
  });

const blobNames = () => [...hoisted.folder.keys()].filter((n) => n.startsWith(BLOB_PREFIX));
const blobPuts = () => hoisted.calls.filter((c) => c.startsWith(`put:${BLOB_PREFIX}`));

/** The body currently in the folder, opened with this phone's key. */
async function savedBody() {
  const key = (await loadRecoveryKey(OWNER))!;
  const env = JSON.parse(hoisted.folder.get(BLOB)!.content) as { sealed: string };
  return parseBody(openBackup(key, env.sealed, backupAad(OWNER)), OWNER);
}

beforeEach(async () => {
  hoisted.keystore.clear();
  hoisted.folder.clear();
  hoisted.calls.length = 0;
  hoisted.failPut = null;
  hoisted.failRemove = false;
  hoisted.corruptStaging = false;
  hoisted.failCommit = false;
  hoisted.beforeCommit = null;
  hoisted.beforeUpload = null;
  hoisted.failRead = null;
  hoisted.afterFind = null;
  hoisted.afterPut = null;
  hoisted.nextId = 1;
  hoisted.netType = 'wifi';
  await AsyncStorage.clear();
  await saveTokens('gdrive', OWNER, TOKENS);
});

describe('payload with files', () => {
  const ref = { kind: 'photo' as const, path: PHOTO, hash: 'ab'.repeat(32), size: 3 };

  it('round-trips the file list and the documents index', () => {
    const body = buildBody(OWNER, [], new Date(), [], [ref], INDEX);
    const back = parseBody(JSON.stringify(body), OWNER);
    expect(back.files).toEqual([ref]);
    expect(back.docIndex).toEqual(INDEX);
  });

  it('reads an old payload with no files, and writes none when there are none', () => {
    const old = JSON.stringify({ ownerId: OWNER, createdAt: 'x', records: [] });
    expect(parseBody(old, OWNER).files).toBeUndefined();
    expect(buildBody(OWNER, [], new Date())).not.toHaveProperty('files');
  });

  it('drops entries that point outside this owner or the two folders', () => {
    const bad = [
      { ...ref, path: `personal-photos/someone-else/p.jpg` },
      { ...ref, path: `property-docs/../escape.pdf`, kind: 'propertyDoc' },
      { ...ref, hash: 'nothex' },
    ];
    const body = { ownerId: OWNER, createdAt: 'x', records: [], files: [...bad, ref] };
    expect(parseBody(JSON.stringify(body), OWNER).files).toEqual([ref]);
  });
});

describe('backing files up', () => {
  it('sends blobs before the body, then skips unchanged files next time', async () => {
    const disk = fakeDisk({ [PHOTO]: 'photo-bytes', [DOC]: 'pdf' }, INDEX);
    const first = await run(disk.port);
    expect(first.ok && first.last.files).toBe(2);
    expect(blobNames()).toHaveLength(2);
    const lastBlob = Math.max(...blobPuts().map((c) => hoisted.calls.indexOf(c)));
    expect(lastBlob).toBeLessThan(hoisted.calls.indexOf(`put:${BLOB}.pending`));
    expect((await savedBody()).docIndex).toEqual(INDEX);

    hoisted.calls.length = 0;
    await run(disk.port);
    expect(blobPuts()).toHaveLength(0);
  });

  it('seals the blob with the backup key, not in the clear', async () => {
    const disk = fakeDisk({ [PHOTO]: 'secret-photo-bytes' });
    await run(disk.port);
    const stored = [...hoisted.folder.values()].find((f) => f.name.startsWith(BLOB_PREFIX))!;
    expect(stored.content).not.toContain('secret');
    expect(stored.content).not.toContain(btoa('secret-photo-bytes'));
  });

  it('removes only blobs the newest body no longer references', async () => {
    const disk = fakeDisk({ [PHOTO]: 'one', [DOC]: 'two' }, INDEX);
    await run(disk.port);
    const key = (await loadRecoveryKey(OWNER))!;
    const keepName = blobName(key, hashBytes(enc('two')));
    const goneName = blobName(key, hashBytes(enc('one')));
    hoisted.folder.set('other-file.json', {
      remoteId: 'x',
      name: 'other-file.json',
      content: '{}',
    });
    disk.files.delete(PHOTO);

    await run(disk.port);
    expect(blobNames()).toEqual([keepName]);
    expect(hoisted.folder.has(goneName)).toBe(false);
    expect(hoisted.folder.has('other-file.json')).toBe(true);
    expect(hoisted.folder.has(BLOB)).toBe(true);
  });

  it('orphanBlobs never lists a referenced name, nor a non-blob file', () => {
    const key = new Uint8Array(32).fill(7);
    const ref = { kind: 'photo' as const, path: PHOTO, hash: 'cd'.repeat(32), size: 1 };
    const file = (name: string) => ({ remoteId: name, name, size: 1, modifiedAt: null });
    const out = orphanBlobs(
      key,
      [file(blobName(key, ref.hash)), file(`${BLOB_PREFIX}stale`), file('backup.json')],
      [ref],
    );
    expect(out.map((f) => f.name)).toEqual([`${BLOB_PREFIX}stale`]);
  });

  it('a file that fails to upload does not fail the backup, is left out of the body, and keeps the sweep off', async () => {
    const disk = fakeDisk({ [PHOTO]: 'one', [DOC]: 'two' }, INDEX);
    await run(disk.port);
    const key = (await loadRecoveryKey(OWNER))!;
    const photoBlob = blobName(key, hashBytes(enc('one')));
    const docBlob = blobName(key, hashBytes(enc('two')));
    // The photo changes and its new blob cannot be sent; the old photo's blob must survive.
    disk.files.set(PHOTO, enc('one-edited'));
    hoisted.failPut = blobName(key, hashBytes(enc('one-edited')));

    const result = await run(disk.port);
    expect(result.ok && result.last.filesFailed).toBe(1);
    expect((await savedBody()).files?.map((f) => f.path)).toEqual([DOC]);
    expect(hoisted.folder.has(photoBlob)).toBe(true);
    expect(hoisted.folder.has(docBlob)).toBe(true);
  });

  it('does not touch any file when the network setting is Wi-Fi only and the phone is on mobile data', async () => {
    hoisted.netType = 'cellular';
    const disk = fakeDisk({ [PHOTO]: 'one' });
    const result = await run(disk.port, { network: SyncNetworkPreference.Wifi, manual: false });
    expect(result).toEqual({ ok: false, refusal: 'network-policy' });
    expect(blobPuts()).toHaveLength(0);
  });

  it('skips a file over the size cap, without error', async () => {
    const disk = fakeDisk({ [PHOTO]: 'x'.repeat(9 * 1024 * 1024) });
    const result = await run(disk.port);
    expect(result.ok).toBe(true);
    expect(blobNames()).toHaveLength(0);
  });
});

describe('restoring files', () => {
  async function backedUp(initial: Record<string, string>, index: DocIndex = {}) {
    await run(fakeDisk(initial, index).port);
    const scan = await scanBackup({ ownerId: OWNER, localIds: new Set() });
    if (!scan.ok) throw new Error('scan failed');
    return scan;
  }

  it('brings back missing files at their exact paths and restores the documents index', async () => {
    const scan = await backedUp({ [PHOTO]: 'photo', [DOC]: 'pdf' }, INDEX);
    const fresh = fakeDisk();
    const result = await restoreFiles({
      ownerId: OWNER,
      provider: scan.provider,
      body: scan.body,
      files: fresh.port,
    });
    expect(result).toMatchObject({ restored: 2, already: 0, skipped: 0, failed: 0 });
    expect(new TextDecoder().decode(fresh.files.get(PHOTO))).toBe('photo');
    expect(new TextDecoder().decode(fresh.files.get(DOC))).toBe('pdf');
    expect(fresh.index()).toEqual(INDEX);
  });

  it('never overwrites a file that is already on the phone', async () => {
    const scan = await backedUp({ [PHOTO]: 'photo' });
    const here = fakeDisk({ [PHOTO]: 'newer local photo' });
    const result = await restoreFiles({
      ownerId: OWNER,
      provider: scan.provider,
      body: scan.body,
      files: here.port,
    });
    expect(result).toMatchObject({ restored: 0, already: 1 });
    expect(here.writes).toEqual([]);
    expect(new TextDecoder().decode(here.files.get(PHOTO))).toBe('newer local photo');
  });

  it('skips a corrupt or missing blob, counts it, and still restores the rest', async () => {
    const scan = await backedUp({
      [PHOTO]: 'photo',
      [DOC]: 'pdf',
      [`personal-photos/${OWNER}/p2.jpg`]: 'third',
    });
    const key = (await loadRecoveryKey(OWNER))!;
    const bad = hoisted.folder.get(blobName(key, hashBytes(enc('photo'))))!;
    hoisted.folder.set(bad.name, { ...bad, content: JSON.stringify('v1:AAAA-not-a-real-blob') });
    hoisted.folder.delete(blobName(key, hashBytes(enc('third'))));

    const fresh = fakeDisk();
    const result = await restoreFiles({
      ownerId: OWNER,
      provider: scan.provider,
      body: scan.body,
      files: fresh.port,
    });
    expect(result).toMatchObject({ restored: 1, skipped: 2, failed: 0 });
    expect([...fresh.files.keys()]).toEqual([DOC]);
  });

  it('a blob swapped for another file fails its hash check', async () => {
    const scan = await backedUp({ [PHOTO]: 'photo', [DOC]: 'pdf' });
    const key = (await loadRecoveryKey(OWNER))!;
    const a = hoisted.folder.get(blobName(key, hashBytes(enc('photo'))))!;
    const b = hoisted.folder.get(blobName(key, hashBytes(enc('pdf'))))!;
    hoisted.folder.set(a.name, { ...a, content: b.content });
    const fresh = fakeDisk();
    const result = await restoreFiles({
      ownerId: OWNER,
      provider: scan.provider,
      body: scan.body,
      files: fresh.port,
    });
    expect(result.skipped).toBe(1);
    expect(fresh.files.has(PHOTO)).toBe(false);
  });

  it('pure helpers: only missing files are fetched; the index never invents a file', () => {
    const refs = [
      { kind: 'photo' as const, path: PHOTO, hash: 'a'.repeat(64), size: 1 },
      { kind: 'propertyDoc' as const, path: DOC, hash: 'b'.repeat(64), size: 1 },
    ];
    expect(filesToRestore(refs, (p) => p === PHOTO)).toMatchObject({ already: 1 });
    expect(mergeDocIndex({}, INDEX, () => false)).toEqual({});
    expect(mergeDocIndex(INDEX, INDEX, () => true)).toEqual(INDEX);
  });
});

describe('key handling', () => {
  it('a key is needed to open a blob', async () => {
    const disk = fakeDisk({ [PHOTO]: 'photo' });
    await run(disk.port);
    const wrong = parseRecoveryKey('22'.repeat(32))!;
    expect(wrong).toBeTruthy();
    const stored = [...hoisted.folder.values()].find((f) => f.name.startsWith(BLOB_PREFIX))!;
    expect(() => openBackup(wrong, JSON.parse(stored.content) as string, 'x')).toThrow();
  });
});
