/**
 * Photos and documents in the backup: sealed blobs named by hash, uploaded before the body,
 * swept only when unreferenced, and restored additively. A fake provider folder and an
 * in-memory stand-in for the document folder.
 */

import type { LocalFileInfo, LocalFilesPort } from '../src/lib/backup/files';
import type { DocIndex } from '../src/lib/propertyDocsPure';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const hoisted = vi.hoisted(() => ({
  secrets: new Map<string, string>(),
  /** The provider's folder: name -> file. */
  folder: new Map<string, { remoteId: string; name: string; content: string }>(),
  /** Provider writes and reads in order, so an ordering claim can be asserted. */
  calls: [] as string[],
  /** A `put` of this name throws. */
  failPut: null as string | null,
  nextId: 1,
  netType: 'wifi' as string,
}));

vi.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK: 'after-first-unlock',
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'after-first-unlock-this-device-only',
  getItemAsync: async (key: string) => hoisted.secrets.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => void hoisted.secrets.set(key, value),
  deleteItemAsync: async (key: string) => void hoisted.secrets.delete(key),
}));
vi.mock('expo-crypto', () => ({
  getRandomBytes: (n: number) => globalThis.crypto.getRandomValues(new Uint8Array(n)),
}));
vi.mock('expo-network', () => ({
  addNetworkStateListener: () => ({ remove() {} }),
  getNetworkStateAsync: async () => ({ isInternetReachable: true, type: hoisted.netType }),
  NetworkStateType: { WIFI: 'wifi', CELLULAR: 'cellular' },
}));
vi.mock('react-native', () => ({ Platform: { OS: 'android', select: (o: any) => o.android } }));
vi.mock('expo-web-browser', () => ({ maybeCompleteAuthSession: () => undefined }));
vi.mock('expo-auth-session', () => ({ AuthRequest: class {}, makeRedirectUri: () => 'x' }));
vi.mock('@/lib/observability', () => ({ reportHandled: vi.fn() }));

/** A provider folder that really holds files, with the staging-then-rename commit the engine uses. */
vi.mock('@/lib/cloud/providers', () => {
  const stat = (f: { remoteId: string; name: string; content: string }) => ({
    remoteId: f.remoteId,
    name: f.name,
    size: f.content.length,
    modifiedAt: null,
  });
  const byId = (id: string) => [...hoisted.folder.values()].find((f) => f.remoteId === id);
  const provider = {
    id: 'gdrive' as const,
    label: 'Drive',
    isConfigured: () => true,
    ensureValid: async (t: unknown) => t,
    find: async (_t: unknown, name: string) => {
      const f = hoisted.folder.get(name);
      return f ? stat(f) : null;
    },
    list: async (_t: unknown, prefix: string) =>
      [...hoisted.folder.values()].filter((f) => f.name.startsWith(prefix)).map(stat),
    put: async (_t: unknown, name: string, content: string) => {
      hoisted.calls.push(`put:${name}`);
      if (hoisted.failPut === name) throw new Error('no space');
      const file = { remoteId: `id-${hoisted.nextId++}`, name, content };
      hoisted.folder.set(name, file);
      return stat(file);
    },
    commit: async (_t: unknown, remoteId: string, name: string) => {
      const file = byId(remoteId)!;
      hoisted.folder.delete(file.name);
      hoisted.folder.set(name, { ...file, name });
      return stat({ ...file, name });
    },
    read: async (_t: unknown, remoteId: string) => byId(remoteId)!.content,
    remove: async (_t: unknown, remoteId: string) => {
      hoisted.calls.push(`remove:${byId(remoteId)?.name}`);
      const file = byId(remoteId);
      if (file) hoisted.folder.delete(file.name);
    },
  };
  return {
    providerFor: () => provider,
    defaultProviderId: () => 'gdrive',
    restoreOrder: () => ['gdrive'],
  };
});

const AsyncStorage = (await import('@react-native-async-storage/async-storage')).default;
const { saveTokens } = await import('../src/lib/cloud/tokens');
const { runBackup, scanBackup, restoreFiles, backupFileName } =
  await import('../src/lib/backup/engine');
const { buildBody, parseBody, backupAad } = await import('../src/lib/backup/payload');
const {
  BLOB_PREFIX,
  ownsProperty,
  propertyIdOfPath,
  blobName,
  hashBytes,
  orphanBlobs,
  filesToRestore,
  mergeDocIndex,
} = await import('../src/lib/backup/files');
const { loadRecoveryKey, openBackup, parseRecoveryKey } =
  await import('../src/lib/backup/recoveryKey');
const { BackupTier } = await import('../src/lib/backup/tier');
const { SyncNetworkPreference } = await import('../src/lib/syncNetwork');

const OWNER = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa';
const TOKENS = { accessToken: 'at', refreshToken: 'rt', expiresAt: null };
const BLOB = backupFileName(OWNER);
const enc = (text: string) => new TextEncoder().encode(text);

const PHOTO = `personal-photos/${OWNER}/p1.jpg`;
const DOC = 'property-docs/a/d1.pdf';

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
  a: [{ id: 'd1', name: 'Lease', mime: 'application/pdf', size: 3, slot: 'agreement' }],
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
  hoisted.secrets.clear();
  hoisted.folder.clear();
  hoisted.calls.length = 0;
  hoisted.failPut = null;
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

describe('two accounts on one phone', () => {
  it("never backs up the other account's documents", async () => {
    const mine = 'property-docs/a/d1.pdf';
    const theirs = 'property-docs/zzz-other/d2.pdf';
    const disk = fakeDisk({ [mine]: 'mine', [theirs]: 'theirs', [PHOTO]: 'photo' });
    // Record 'a' is this account's (see `run`); 'zzz-other' belongs to the first account.
    const result = await run(disk.port);
    expect(result.ok && result.last.files).toBe(2);
    expect((await savedBody()).files?.map((f) => f.path).sort()).toEqual([mine, PHOTO].sort());
    const key = (await loadRecoveryKey(OWNER))!;
    expect(hoisted.folder.has(blobName(key, hashBytes(enc('theirs'))))).toBe(false);
  });

  it('owns a property through a couple space it is still in, by exact id', () => {
    const couple = [{ groupId: 'g1', name: 'x', records: '[{"id":"rental-9"}]' }];
    expect(ownsProperty('g1', [], couple)).toBe(true);
    expect(ownsProperty('rental-9', [], couple)).toBe(true);
    expect(ownsProperty('rental-8', [], couple)).toBe(false);
    expect(ownsProperty('rental-9', [], [{ ...couple[0]!, former: true }])).toBe(false);
  });

  it('a substring of another record, an empty id or a malformed couple never counts as owned', () => {
    const couple = [{ groupId: 'g1', name: 'x', records: '[{"id":"rental-99","note":"abc"}]' }];
    expect(ownsProperty('rental-9', [], couple)).toBe(false);
    expect(ownsProperty('abc', [], couple)).toBe(false);
    expect(ownsProperty('', [], couple)).toBe(false);
    expect(ownsProperty('x', [], [{ groupId: 'g', name: 'x', records: 'not json' }])).toBe(false);
    expect(ownsProperty('', [{ id: '' }], [])).toBe(false);
  });

  it('rejects document paths with an empty or extra segment', () => {
    expect(propertyIdOfPath('property-docs/a/d.pdf')).toBe('a');
    for (const bad of [
      'property-docs//d.pdf',
      'property-docs/a/',
      'property-docs/a/b/d.pdf',
      'property-docs/a',
    ])
      expect(propertyIdOfPath(bad)).toBeNull();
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
