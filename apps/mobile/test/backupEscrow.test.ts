/**
 * The escrowed key, end to end, against a fake appDataFolder.
 *
 * `backupTiers.test.ts` pins the decisions; this one pins the I/O they ask for,
 * because the states that matter are all about *what is left in the folder*
 * when something stops halfway. Three claims in particular are load-bearing and
 * would otherwise only ever be tested by somebody on a new phone:
 *
 * 1. An account made under the build before tiers keeps working, and its
 *    envelope — which carries no tier at all — stays readable.
 * 2. The upgrade deletes the escrowed key only after the re-seal has landed.
 * 3. A restore knows which tier the blob it found belongs to, and asks for a
 *    key only when there is one to ask for.
 */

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
  getNetworkStateAsync: async () => ({ isInternetReachable: true, type: 'wifi' }),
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
const { runBackup, scanBackup, upgradeToExtra, backupFileName, keyOpensBackup } =
  await import('../src/lib/backup/engine');
const { backupAad, buildBody, buildFile, BACKUP_FORMAT, BACKUP_VERSION, BACKUP_ALG } =
  await import('../src/lib/backup/payload');
const { bytesToHex, loadRecoveryKey, parseRecoveryKey, saveRecoveryKey, sealBackup, backupNonce } =
  await import('../src/lib/backup/recoveryKey');
const { BackupTier, buildEscrow, escrowFileName, parseEscrow } =
  await import('../src/lib/backup/tier');
const { loadBackupSettings } = await import('../src/lib/backup/settings');
const { SyncNetworkPreference } = await import('../src/lib/syncNetwork');

const OWNER = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa';
const OLD_KEY = parseRecoveryKey('11'.repeat(32))!;
const TOKENS = { accessToken: 'at', refreshToken: 'rt', expiresAt: null };

const BLOB = backupFileName(OWNER);
const ESCROW = escrowFileName(OWNER);

/**
 * Forget only this device's recovery key.
 *
 * Not the whole keystore: the OAuth tokens live there too, so clearing it
 * outright unlinks the Google account and every "a new phone" case below turns
 * into "not connected" instead of the state it meant to describe.
 */
const forgetDeviceKey = (): void => {
  for (const key of [...hoisted.keystore.keys()]) {
    if (key.includes('recovery_key')) hoisted.keystore.delete(key);
  }
};

const row = (id: string) => ({
  id,
  record_kind: 'expense',
  data: { amount: 1200 },
  created_at: '2026-09-01T00:00:00.000Z',
  deleted_at: null,
});

const run = (
  tier: (typeof BackupTier)[keyof typeof BackupTier],
  records = [row('a')],
  extra: Partial<Parameters<typeof runBackup>[0]> = {},
) =>
  runBackup({
    ownerId: OWNER,
    records,
    tier,
    network: SyncNetworkPreference.Both,
    manual: true,
    // By default this phone made whatever is on Drive; guard tests override it.
    knownBackupAt: Date.now() + 60_000,
    ...extra,
  });

/** The envelope currently in the folder, parsed as JSON. */
const envelope = (): Record<string, unknown> =>
  JSON.parse(hoisted.folder.get(BLOB)!.content) as Record<string, unknown>;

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
  await AsyncStorage.clear();
  await saveTokens('gdrive', OWNER, TOKENS);
});

describe('Standard, on a phone that has never held a key', () => {
  it('mints one, puts a copy in the folder, and says so in the envelope', async () => {
    expect((await run(BackupTier.Standard)).ok).toBe(true);

    const escrowed = parseEscrow(hoisted.folder.get(ESCROW)!.content);
    expect(escrowed.tier).toBe(BackupTier.Standard);
    expect(envelope().tier).toBe(BackupTier.Standard);
    // And the key is on the phone too, so the next run needs no round trip.
    expect(bytesToHex((await loadRecoveryKey(OWNER))!)).toBe(escrowed.key);
  });

  it('escrows before it stores locally, so the folder is never the one without it', async () => {
    await run(BackupTier.Standard);
    // The state Standard must never be in is a key on the phone with no copy in
    // the folder, because the screen is at that moment promising a new phone
    // will find it.
    expect(hoisted.calls.indexOf(`put:${ESCROW}`)).toBeLessThan(
      hoisted.calls.indexOf(`put:${BLOB}`),
    );
  });
});

describe('Standard, on a second phone signed into the same Google account', () => {
  it('adopts the escrowed key instead of minting a rival one', async () => {
    await run(BackupTier.Standard);
    const first = hoisted.folder.get(ESCROW)!.content;

    // A new phone: same folder, no key of its own.
    forgetDeviceKey();
    expect((await run(BackupTier.Standard)).ok).toBe(true);

    expect(hoisted.folder.get(ESCROW)!.content).toBe(first);
    expect(bytesToHex((await loadRecoveryKey(OWNER))!)).toBe(parseEscrow(first).key);
  });

  it('restores with nothing asked of anybody', async () => {
    await run(BackupTier.Standard, [row('a'), row('b')]);
    forgetDeviceKey();

    const scan = await scanBackup({ ownerId: OWNER, localIds: new Set() });
    expect(scan.ok).toBe(true);
    if (!scan.ok) return;
    expect(scan.tier).toBe(BackupTier.Standard);
    expect(scan.plan.restore.map((record) => record.id)).toEqual(['a', 'b']);
  });

  it('throws the phone’s stale key away rather than sealing under it', async () => {
    await run(BackupTier.Standard);
    const escrowed = parseEscrow(hoisted.folder.get(ESCROW)!.content).key;
    // The half-finished-upgrade state: a newer key on the phone, the older one
    // still in the folder, the blob still sealed under the older one.
    await saveRecoveryKey(OWNER, parseRecoveryKey('22'.repeat(32))!);

    await run(BackupTier.Standard);
    expect(bytesToHex((await loadRecoveryKey(OWNER))!)).toBe(escrowed);
    expect((await scanBackup({ ownerId: OWNER, localIds: new Set() })).ok).toBe(true);
  });

  it('repairs a missing escrow instead of sealing Standard under a device-only key', async () => {
    await run(BackupTier.Standard, [row('a')]);
    const first = parseEscrow(hoisted.folder.get(ESCROW)!.content).key;
    hoisted.folder.delete(ESCROW);

    expect((await run(BackupTier.Standard, [row('b')])).ok).toBe(true);
    const second = parseEscrow(hoisted.folder.get(ESCROW)!.content).key;
    expect(second).not.toBe(first);
    expect(bytesToHex((await loadRecoveryKey(OWNER))!)).toBe(second);
    forgetDeviceKey();
    const scan = await scanBackup({ ownerId: OWNER, localIds: new Set() });
    expect(scan.ok).toBe(true);
    if (!scan.ok) return;
    expect(scan.plan.restore.map((record) => record.id)).toEqual(['b']);
  });
});

describe('an account made under the build before tiers', () => {
  /** Exactly what the first build wrote: no tier field, no key in the folder. */
  const writeLegacyBlob = (records: readonly ReturnType<typeof row>[]) => {
    const body = buildBody(OWNER, records, new Date('2026-09-01T00:00:00.000Z'));
    const sealed = sealBackup(OLD_KEY, backupNonce(), JSON.stringify(body), backupAad(OWNER));
    hoisted.folder.set(BLOB, {
      remoteId: 'legacy-1',
      name: BLOB,
      content: JSON.stringify({
        format: BACKUP_FORMAT,
        version: BACKUP_VERSION,
        alg: BACKUP_ALG,
        createdAt: body.createdAt,
        sealed,
      }),
    });
  };

  it('still opens, with no prompt and no loss', async () => {
    writeLegacyBlob([row('a'), row('b')]);
    await saveRecoveryKey(OWNER, OLD_KEY);

    const scan = await scanBackup({ ownerId: OWNER, localIds: new Set() });
    expect(scan.ok).toBe(true);
    if (!scan.ok) return;
    // A file with no tier is an extra-protection file, because that is what it
    // was — the key was never anywhere but that phone.
    expect(scan.tier).toBe(BackupTier.Extra);
    expect(scan.plan.restore).toHaveLength(2);
  });

  it('keeps backing up on Extra without ever touching the folder’s key file', async () => {
    writeLegacyBlob([row('a')]);
    await saveRecoveryKey(OWNER, OLD_KEY);

    expect((await run(BackupTier.Extra)).ok).toBe(true);
    expect(hoisted.folder.has(ESCROW)).toBe(false);
    expect(envelope().tier).toBe(BackupTier.Extra);
    // And the key it used is still theirs, unchanged.
    expect(bytesToHex((await loadRecoveryKey(OWNER))!)).toBe(bytesToHex(OLD_KEY));
  });

  it('refuses rather than minting a second key when the keystore is empty', async () => {
    writeLegacyBlob([row('a')]);
    expect(await run(BackupTier.Extra)).toEqual({ ok: false, refusal: 'no-key' });
    expect(hoisted.folder.get(BLOB)!.remoteId).toBe('legacy-1');
  });
});

describe('a restore that cannot happen from here', () => {
  it('tells the person which key to find, and says what it found', async () => {
    await saveRecoveryKey(OWNER, OLD_KEY);
    await run(BackupTier.Extra);
    forgetDeviceKey();

    const scan = await scanBackup({ ownerId: OWNER, localIds: new Set() });
    expect(scan.ok).toBe(false);
    if (scan.ok) return;
    expect(scan.refusal).toBe('needs-key');
    // The metadata is outside the AEAD, so the fork can be offered before the
    // attempt rather than reported after it.
    expect(scan.found?.tier).toBe(BackupTier.Extra);
    expect(scan.found?.size).toBeGreaterThan(0);
  });

  it('says a Standard backup is beyond saving when its key file has gone', async () => {
    await run(BackupTier.Standard);
    // Drive's storage settings offer "Delete hidden app data", and it deletes
    // exactly this. There is nothing to type, so nothing may ask for it.
    hoisted.folder.delete(ESCROW);
    forgetDeviceKey();

    const scan = await scanBackup({ ownerId: OWNER, localIds: new Set() });
    expect(scan.ok).toBe(false);
    if (scan.ok) return;
    expect(scan.refusal).toBe('key-lost');
  });
});

describe('turning Extra protection on', () => {
  const NEW_KEY = parseRecoveryKey('33'.repeat(32))!;

  it('re-seals first and only then deletes the escrowed key', async () => {
    await run(BackupTier.Standard, [row('a'), row('b')]);
    hoisted.calls.length = 0;

    const result = await upgradeToExtra({ ownerId: OWNER, records: [], key: NEW_KEY });
    expect(result.ok).toBe(true);

    const put = hoisted.calls.indexOf(`put:${BLOB}`);
    const removed = hoisted.calls.findIndex((call) => call.startsWith('remove:'));
    expect(put).toBeGreaterThanOrEqual(0);
    expect(removed).toBeGreaterThan(put);
    expect(hoisted.folder.has(ESCROW)).toBe(false);
    expect(envelope().tier).toBe(BackupTier.Extra);
  });

  it('keeps a concurrent automatic Standard run out while the upgrade is in flight', async () => {
    await run(BackupTier.Standard, [row('a')]);
    let releaseRead!: () => void;
    const originalRead = hoisted.folder.get(BLOB)!.remoteId;
    const pendingRead = new Promise<string>((resolve) => {
      releaseRead = () => resolve(hoisted.folder.get(BLOB)!.content);
    });
    const readName = `read:${originalRead}`;
    hoisted.calls.length = 0;
    const provider = (await import('../src/lib/cloud/providers')).providerFor('gdrive');
    const realRead = provider.read;
    provider.read = async (tokens, remoteId) => {
      if (remoteId === originalRead) {
        hoisted.calls.push(readName);
        return pendingRead;
      }
      return realRead(tokens, remoteId);
    };

    try {
      const upgrading = upgradeToExtra({ ownerId: OWNER, records: [], key: NEW_KEY });
      await vi.waitFor(() => expect(hoisted.calls).toContain(readName));
      await expect(run(BackupTier.Standard, [row('auto')])).resolves.toEqual({
        ok: false,
        refusal: 'busy',
      });
      releaseRead();
      expect((await upgrading).ok).toBe(true);
    } finally {
      provider.read = realRead;
    }
  });

  it('carries the records over rather than starting a new backup', async () => {
    await run(BackupTier.Standard, [row('a'), row('b')]);
    await upgradeToExtra({ ownerId: OWNER, records: [], key: NEW_KEY });

    const scan = await scanBackup({ ownerId: OWNER, localIds: new Set() });
    expect(scan.ok).toBe(true);
    if (!scan.ok) return;
    expect(scan.plan.restore.map((record) => record.id)).toEqual(['a', 'b']);
  });

  it('leaves the key in the folder when the re-seal fails', async () => {
    await run(BackupTier.Standard, [row('a')]);
    const before = hoisted.folder.get(BLOB)!.content;
    hoisted.failPut = BLOB;

    await expect(upgradeToExtra({ ownerId: OWNER, records: [], key: NEW_KEY })).rejects.toThrow();

    // Nothing on Drive moved: the escrowed key is still there, the blob is
    // still the one it opens, and the account is still Standard. That is the
    // failure the ordering exists to make cheap.
    expect(hoisted.folder.has(ESCROW)).toBe(true);
    expect(hoisted.folder.get(BLOB)!.content).toBe(before);
    expect((await loadBackupSettings(OWNER)).tier).toBeNull();
    expect((await scanBackup({ ownerId: OWNER, localIds: new Set() })).ok).toBe(true);
  });

  it('still counts as done when only the delete fails, and sweeps it next run', async () => {
    await run(BackupTier.Standard, [row('a')]);
    hoisted.failRemove = true;

    const result = await upgradeToExtra({ ownerId: OWNER, records: [], key: NEW_KEY });
    expect(result.ok).toBe(true);
    // The blob is already sealed under a key Google does not hold, which is the
    // promise; the file left behind opens nothing, because a restore reads the
    // blob's tier and not the folder's contents.
    expect(result.ok && result.state.escrowCleared).toBe(false);
    expect(hoisted.folder.has(ESCROW)).toBe(true);
    expect((await loadBackupSettings(OWNER)).tier).toBe(BackupTier.Extra);

    hoisted.failRemove = false;
    hoisted.corruptStaging = false;
    hoisted.beforeUpload = null;
    expect((await run(BackupTier.Extra)).ok).toBe(true);
    expect(hoisted.folder.has(ESCROW)).toBe(false);
  });

  it('works from nothing at all, sealing the ledger in hand', async () => {
    // Somebody who links an account and turns Extra protection on before a
    // single backup has run. There is no body to re-seal, so the live ledger is
    // what goes up — the same bytes an ordinary run would have sent.
    const result = await upgradeToExtra({
      ownerId: OWNER,
      records: [row('a')],
      key: NEW_KEY,
    });
    expect(result.ok).toBe(true);
    expect(envelope().tier).toBe(BackupTier.Extra);
    expect(hoisted.folder.has(ESCROW)).toBe(false);
  });
});

describe('when the folder cannot be read rather than being empty', () => {
  it('refuses the run instead of minting over the key it failed to read', async () => {
    // The worst path this design has. `openEscrow` used to answer null for any
    // failure, so a 500 on the key file read as "there is no key" — and the
    // engine would mint a fresh one, PATCH it over the file it could not read,
    // and re-seal the blob under it. One unlucky request and the only copy of
    // somebody's ledger is unopenable, reported as a successful backup.
    await run(BackupTier.Standard);
    const escrowedBefore = hoisted.folder.get(ESCROW)!.content;
    const blobBefore = hoisted.folder.get(BLOB)!.content;
    // A phone that holds no key of its own, so the escrow is the only way it
    // can seal anything — the new-phone case, where the local ledger is also
    // the emptiest it will ever be.
    forgetDeviceKey();
    hoisted.failRead = hoisted.folder.get(ESCROW)!.remoteId;

    await expect(run(BackupTier.Standard, [row('b')])).rejects.toThrow();

    // Nothing moved. Both files are byte-for-byte what they were.
    expect(hoisted.folder.get(ESCROW)!.content).toBe(escrowedBefore);
    expect(hoisted.folder.get(BLOB)!.content).toBe(blobBefore);
  });

  it('still treats a key file that will never parse as no key file', async () => {
    // The other half of the distinction: this one cannot be retried into
    // working, so minting is the repair rather than the mistake.
    await run(BackupTier.Standard);
    forgetDeviceKey();
    const file = hoisted.folder.get(ESCROW)!;
    hoisted.folder.set(ESCROW, { ...file, content: 'not json at all' });

    expect((await run(BackupTier.Standard, [row('b')])).ok).toBe(true);
    expect(parseEscrow(hoisted.folder.get(ESCROW)!.content).key).toHaveLength(64);
  });
});

describe('a second phone that has not heard about an upgrade', () => {
  it('refuses rather than overwriting the Extra blob with a Standard one', async () => {
    // Phone A upgraded: the blob is sealed under a key only A holds and the
    // escrow is gone. Phone B is still Standard and still holds the old key. It
    // must not seal its own Standard backup over A's — that would leave a blob
    // A cannot open, with no escrow beside it for anybody else either.
    await run(BackupTier.Standard);
    await saveRecoveryKey(OWNER, OLD_KEY);
    hoisted.folder.set(BLOB, {
      ...hoisted.folder.get(BLOB)!,
      content: JSON.stringify(
        buildFile(
          sealBackup(
            OLD_KEY,
            backupNonce(),
            JSON.stringify(buildBody(OWNER, [row('a')], new Date())),
            backupAad(OWNER),
          ),
          new Date().toISOString(),
          BackupTier.Extra,
        ),
      ),
    });
    hoisted.folder.delete(ESCROW);
    const blobBefore = hoisted.folder.get(BLOB)!.content;

    const result = await run(BackupTier.Standard, [row('b')]);

    expect(result.ok).toBe(false);
    expect(result.ok === false && result.refusal).toBe('needs-key');
    expect(hoisted.folder.get(BLOB)!.content).toBe(blobBefore);
    expect(hoisted.folder.has(ESCROW)).toBe(false);
  });
});

describe('background backup safety', () => {
  it('preserves the last good backup and removes staging when verification fails, then retries', async () => {
    await run(BackupTier.Standard);
    const good = hoisted.folder.get(BLOB)!.content;
    hoisted.corruptStaging = true;
    await expect(run(BackupTier.Standard, [row('new')])).rejects.toThrow('verification');
    expect(hoisted.folder.get(BLOB)!.content).toBe(good);
    expect(hoisted.folder.has(`${BLOB}.pending`)).toBe(false);
    hoisted.corruptStaging = false;
    expect((await run(BackupTier.Standard, [row('new')])).ok).toBe(true);
    expect((await loadBackupSettings(OWNER)).last).not.toBeNull();
  });
  it('guards duplicate starts and cancels before commit without replacing the good backup', async () => {
    const { cancelBackup, backupSnapshot } = await import('@/lib/backup/background');
    await run(BackupTier.Standard);
    const good = hoisted.folder.get(BLOB)!.content;
    let release!: () => void;
    hoisted.beforeUpload = () =>
      new Promise<void>((resolve) => {
        release = resolve;
      });
    const pending = run(BackupTier.Standard, [row('new')]);
    await vi.waitFor(() => expect(release).toBeTypeOf('function'));
    expect(await run(BackupTier.Standard)).toEqual({ ok: false, refusal: 'busy' });
    cancelBackup();
    release();
    expect(await pending).toEqual({ ok: false, refusal: 'cancelled' });
    expect(backupSnapshot().status).toBe('cancelled');
    expect(hoisted.folder.get(BLOB)!.content).toBe(good);
    expect(hoisted.folder.has(`${BLOB}.pending`)).toBe(false);
    hoisted.beforeUpload = null;
    expect((await run(BackupTier.Standard)).ok).toBe(true);
  });
});

describe('verified atomic publication', () => {
  it('cannot reach 100 percent before the server acknowledges commit', async () => {
    const { backupSnapshot } = await import('@/lib/backup/background');
    let release!: () => void;
    hoisted.beforeCommit = () =>
      new Promise<void>((resolve) => {
        release = resolve;
      });
    const pending = run(BackupTier.Standard);
    await vi.waitFor(() => expect(release).toBeTypeOf('function'));
    expect(backupSnapshot()).toEqual({ status: 'uploading', percent: 95 });
    expect(hoisted.folder.has(BLOB)).toBe(false);
    release();
    expect((await pending).ok).toBe(true);
    expect(backupSnapshot()).toEqual({ status: 'complete', percent: 100 });
  });
  it('leaves the previous backup readable when commit fails', async () => {
    await run(BackupTier.Standard);
    const previous = hoisted.folder.get(BLOB)!.content;
    hoisted.failCommit = true;
    await expect(run(BackupTier.Standard, [row('new')])).rejects.toThrow('commit rejected');
    expect(hoisted.folder.get(BLOB)!.content).toBe(previous);
    expect(hoisted.folder.has(`${BLOB}.pending`)).toBe(false);
  });
});

const buildEscrowFor = (key: Uint8Array) => buildEscrow(bytesToHex(key), new Date().toISOString());
const NEW_KEY_2 = parseRecoveryKey('22'.repeat(32))!;

describe('a good Drive backup is not replaced by a smaller or stranger one', () => {
  const GUARD = { knownBackupAt: null };
  const seed = async () => {
    await run(BackupTier.Standard, [row('a'), row('b'), row('c')]);
    return hoisted.folder.get(BLOB)!.content;
  };

  it('refuses a fresh phone with one entry, telling the screen what Drive holds', async () => {
    const before = await seed();
    const result = await run(BackupTier.Standard, [row('new')], GUARD);
    expect(result).toMatchObject({
      ok: false,
      refusal: 'would-overwrite',
      existing: { records: 3, local: 1 },
    });
    expect(hoisted.folder.get(BLOB)!.content).toBe(before);
  });

  it('refuses an automatic run the same way, and an empty ledger always', async () => {
    const before = await seed();
    expect(await run(BackupTier.Standard, [row('new')], { ...GUARD, manual: false })).toMatchObject(
      { refusal: 'would-overwrite' },
    );
    expect(await run(BackupTier.Standard, [], { knownBackupAt: Date.now() + 1 })).toMatchObject({
      refusal: 'would-overwrite',
    });
    expect(hoisted.folder.get(BLOB)!.content).toBe(before);
  });

  it('replaces it when the person chose Replace', async () => {
    await seed();
    const result = await run(BackupTier.Standard, [row('new')], {
      ...GUARD,
      replaceExisting: true,
    });
    expect(result.ok).toBe(true);
    const scan = await scanBackup({ ownerId: OWNER, localIds: new Set() });
    expect(scan.ok && scan.plan.restore.map((r) => r.id)).toEqual(['new']);
  });

  it('does not call a capture missing when this phone already holds it assigned', async () => {
    const cap = { id: 'c', data: {}, createdAt: '2026-12-01', deletedAt: null };
    await run(BackupTier.Standard, [row('a')], { bodyV2: { captures: [cap], tags: [] } });
    const same = { knownBackupAt: 1, bodyV2: { captures: [], tags: [] } };
    expect(await run(BackupTier.Standard, [row('a')], same)).toMatchObject({
      refusal: 'would-overwrite',
    });
    expect(
      (await run(BackupTier.Standard, [row('a')], { ...same, knownCaptureIds: new Set(['c']) })).ok,
    ).toBe(true);
  });

  it('still lets a phone replace its own backup after a few deletions', async () => {
    await seed();
    expect((await run(BackupTier.Standard, [row('a'), row('b')])).ok).toBe(true);
  });

  it('refuses a newer backup from another phone that holds rows this one lacks', async () => {
    await seed();
    const known = Date.parse('2020-01-01T00:00:00Z');
    expect(
      await run(BackupTier.Standard, [row('a'), row('d')], {
        knownBackupAt: known,
      }),
    ).toMatchObject({ refusal: 'would-overwrite' });
  });
});

describe('Extra protection with the wrong key', () => {
  it('does not seal over a backup its key cannot open, and says the key is wrong', async () => {
    await saveRecoveryKey(OWNER, OLD_KEY);
    await run(BackupTier.Extra, [row('a'), row('b')]);
    const before = hoisted.folder.get(BLOB)!.content;

    expect(await keyOpensBackup(OWNER, OLD_KEY)).toBe('opens');
    expect(await keyOpensBackup(OWNER, NEW_KEY_2)).toBe('wrong');

    await saveRecoveryKey(OWNER, NEW_KEY_2);
    expect(await run(BackupTier.Extra, [row('x')], { replaceExisting: true })).toEqual({
      ok: false,
      refusal: 'needs-key',
    });
    expect(hoisted.folder.get(BLOB)!.content).toBe(before);
  });
});

describe('a tier-less legacy backup', () => {
  it('is treated as Extra: a Standard phone with no escrow neither mints nor overwrites', async () => {
    await saveRecoveryKey(OWNER, OLD_KEY);
    await run(BackupTier.Extra, [row('a')]);
    const legacy = JSON.parse(hoisted.folder.get(BLOB)!.content) as Record<string, unknown>;
    delete legacy.tier;
    hoisted.folder.get(BLOB)!.content = JSON.stringify(legacy);
    forgetDeviceKey();

    expect(await run(BackupTier.Standard)).toEqual({ ok: false, refusal: 'needs-key' });
    expect(hoisted.folder.get(BLOB)!.content).toBe(JSON.stringify(legacy));
    expect(hoisted.folder.has(ESCROW)).toBe(false);
  });
});

describe('two fresh phones minting the Standard key', () => {
  const planted = (key: Uint8Array) => ({
    remoteId: 'rival',
    name: ESCROW,
    content: JSON.stringify(buildEscrowFor(key)),
  });

  it('adopts a key another phone escrowed after this one looked', async () => {
    let fired = false;
    hoisted.afterFind = (name) => {
      if (name === ESCROW && !fired) {
        fired = true;
        hoisted.folder.set(ESCROW, planted(NEW_KEY_2));
      }
    };
    expect((await run(BackupTier.Standard)).ok).toBe(true);
    expect(parseEscrow(hoisted.folder.get(ESCROW)!.content).key).toBe(bytesToHex(NEW_KEY_2));
    expect(bytesToHex((await loadRecoveryKey(OWNER))!)).toBe(bytesToHex(NEW_KEY_2));
    const scan = await scanBackup({ ownerId: OWNER, localIds: new Set() });
    expect(scan.ok).toBe(true);
  });

  it('adopts the winner when the other phone writes at the same moment', async () => {
    hoisted.afterPut = (name) => {
      if (name === ESCROW) hoisted.folder.set(ESCROW, planted(NEW_KEY_2));
    };
    expect((await run(BackupTier.Standard)).ok).toBe(true);
    hoisted.afterPut = null;
    expect(bytesToHex((await loadRecoveryKey(OWNER))!)).toBe(bytesToHex(NEW_KEY_2));
    forgetDeviceKey();
    expect((await scanBackup({ ownerId: OWNER, localIds: new Set() })).ok).toBe(true);
  });
});

describe('the upgrade to Extra goes through the staged upload', () => {
  it('stages before committing, and a kill mid-upload leaves the old blob intact', async () => {
    await run(BackupTier.Standard, [row('a')]);
    const before = hoisted.folder.get(BLOB)!.content;
    hoisted.calls.length = 0;
    hoisted.beforeUpload = async () => {
      throw new Error('killed mid-upload');
    };
    await expect(upgradeToExtra({ ownerId: OWNER, records: [], key: NEW_KEY_2 })).rejects.toThrow(
      'killed',
    );
    expect(hoisted.folder.get(BLOB)!.content).toBe(before);

    hoisted.beforeUpload = null;
    hoisted.calls.length = 0;
    expect((await upgradeToExtra({ ownerId: OWNER, records: [], key: NEW_KEY_2 })).ok).toBe(true);
    expect(hoisted.calls.indexOf(`put:${BLOB}.pending`)).toBeGreaterThanOrEqual(0);
    expect(hoisted.calls.indexOf(`put:${BLOB}.pending`)).toBeLessThan(
      hoisted.calls.indexOf(`put:${BLOB}`),
    );
    expect(hoisted.folder.has(`${BLOB}.pending`)).toBe(false);
    expect(envelope().tier).toBe(BackupTier.Extra);
  });
});
