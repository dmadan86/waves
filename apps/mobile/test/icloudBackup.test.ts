/**
 * The iCloud provider and provider selection, with the native module faked as an
 * in-memory container. The real engine, the real tier logic and the real sealing
 * run on top, so "a sealed blob decrypts after a round trip" and "a new phone
 * gets its escrowed key" are claims about the actual code paths.
 *
 * What this cannot show: that Swift, the entitlement and the portal container
 * work. That needs a signed build on a device signed in to iCloud.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  os: 'ios' as string,
  signedIn: true,
  reachable: true,
  /** Next native call of this kind rejects with this error code. */
  failWith: null as { op: string; code: string } | null,
  icloud: new Map<string, { content: string; modifiedAt: number }>(),
  drive: new Map<string, { remoteId: string; content: string }>(),
  driveFinds: 0,
  keystore: new Map<string, string>(),
  clock: 1_000,
}));

const nativeError = (code: string) => Object.assign(new Error(code), { code });
const maybeFail = (op: string) => {
  if (h.failWith?.op === op) {
    const { code } = h.failWith;
    h.failWith = null;
    throw nativeError(code);
  }
};
const info = (name: string) => ({
  name,
  size: h.icloud.get(name)!.content.length,
  modifiedAt: h.icloud.get(name)!.modifiedAt,
});

const fakeNative = {
  isSignedIn: () => h.signedIn,
  isContainerReachable: async () => h.signedIn && h.reachable,
  list: async () => [...h.icloud.keys()].map(info),
  read: async (name: string) => {
    maybeFail('read');
    const file = h.icloud.get(name);
    if (!file) throw nativeError('E_ICLOUD_IO');
    return file.content;
  },
  write: async (name: string, content: string) => {
    maybeFail('write');
    h.icloud.set(name, { content, modifiedAt: ++h.clock });
    return info(name);
  },
  rename: async (from: string, to: string) => {
    const file = h.icloud.get(from);
    if (!file) throw nativeError('E_ICLOUD_IO');
    h.icloud.delete(from);
    h.icloud.set(to, file);
    return info(to);
  },
  remove: async (name: string) => {
    h.icloud.delete(name);
  },
};

vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return h.os;
    },
    select: (o: Record<string, unknown>) => o[h.os] ?? o.default,
  },
}));

// A stand-in Drive, so the registry is the real one and only Drive's network is fake.
vi.mock('../src/lib/cloud/googleDrive', () => ({
  googleDrive: {
    id: 'gdrive',
    label: 'Google Drive',
    isConfigured: () => true,
    connect: async () => null,
    ensureValid: async (t: unknown) => t,
    account: async () => null,
    async find(_t: unknown, name: string) {
      h.driveFinds++;
      const f = h.drive.get(name);
      return f ? { remoteId: f.remoteId, name, size: f.content.length, modifiedAt: null } : null;
    },
    put: async (_t: unknown, name: string, content: string) => {
      h.drive.set(name, { remoteId: name, content });
      return { remoteId: name, name, size: content.length, modifiedAt: null };
    },
    read: async (_t: unknown, id: string) => h.drive.get(id)!.content,
    remove: async (_t: unknown, id: string) => {
      h.drive.delete(id);
    },
  },
}));

vi.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK: 'a',
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'b',
  getItemAsync: async (k: string) => h.keystore.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => void h.keystore.set(k, v),
  deleteItemAsync: async (k: string) => void h.keystore.delete(k),
}));
vi.mock('expo-crypto', () => ({
  getRandomBytes: (n: number) => globalThis.crypto.getRandomValues(new Uint8Array(n)),
}));
vi.mock('expo-network', () => ({
  addNetworkStateListener: () => ({ remove() {} }),
  getNetworkStateAsync: async () => ({ isInternetReachable: true, type: 'wifi' }),
  NetworkStateType: { WIFI: 'wifi', CELLULAR: 'cellular' },
}));
vi.mock('expo-web-browser', () => ({ maybeCompleteAuthSession: () => undefined }));
vi.mock('@/lib/observability', () => ({ reportHandled: vi.fn() }));
vi.mock('expo-auth-session', () => ({
  AuthRequest: class {},
  exchangeCodeAsync: async () => ({}),
  makeRedirectUri: () => 'waves://oauthredirect',
  refreshAsync: async () => ({}),
}));

const AsyncStorage = (await import('@react-native-async-storage/async-storage')).default;
const { chooseProvider, defaultProviderId, restoreOrder, providerFor } =
  await import('../src/lib/cloud/providers');
const { iCloud, setNativeICloudForTests, setICloudKilled } =
  await import('../src/lib/cloud/iCloud');
setNativeICloudForTests(fakeNative as never);
const { isAuthFailure, CloudHttpError } = await import('../src/lib/cloud/http');
const { runBackup, scanBackup, backupFileName, PRIMARY_PROVIDER } =
  await import('../src/lib/backup/engine');
const { loadRecoveryKey, saveRecoveryKey, parseRecoveryKey } =
  await import('../src/lib/backup/recoveryKey');
const { BackupTier, escrowFileName } = await import('../src/lib/backup/tier');
const { SyncNetworkPreference } = await import('../src/lib/syncNetwork');
const { saveTokens } = await import('../src/lib/cloud/tokens');

const OWNER = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa';
const BLOB = backupFileName(OWNER);
const ESCROW = escrowFileName(OWNER);
const TOKENS = { accessToken: 'at', refreshToken: null, expiresAt: null };

const row = (id: string) => ({
  id,
  record_kind: 'expense',
  data: { amount: 4200, note: 'secret-note-xyz' },
  created_at: '2026-09-01T00:00:00.000Z',
  deleted_at: null,
});
const run = (tier: (typeof BackupTier)[keyof typeof BackupTier], records = [row('a')]) =>
  runBackup({
    ownerId: OWNER,
    records,
    tier,
    network: SyncNetworkPreference.Both,
    manual: true,
    knownBackupAt: Date.now() + 60_000,
  });
const scan = () => scanBackup({ ownerId: OWNER, localIds: new Set() });
const newPhone = () => {
  for (const k of [...h.keystore.keys()]) if (k.includes('recovery_key')) h.keystore.delete(k);
};

beforeEach(async () => {
  h.os = 'ios';
  h.signedIn = true;
  h.reachable = true;
  h.failWith = null;
  h.icloud.clear();
  h.drive.clear();
  h.driveFinds = 0;
  h.keystore.clear();
  await AsyncStorage.clear();
});

describe('provider selection', () => {
  it.each([
    ['ios', true, 'icloud'],
    ['ios', false, 'gdrive'],
    ['android', true, 'gdrive'],
    ['android', false, 'gdrive'],
    ['web', true, 'gdrive'],
  ])('%s with iCloud available=%s picks %s', (os, available, expected) => {
    expect(chooseProvider(os, available)).toBe(expected);
  });

  it('iOS signed in to iCloud defaults to iCloud', () => {
    expect(defaultProviderId()).toBe('icloud');
    expect(PRIMARY_PROVIDER).toBe('icloud');
  });

  it('iOS signed out of iCloud falls back to Drive', () => {
    h.signedIn = false;
    expect(iCloud.isConfigured()).toBe(false);
    expect(defaultProviderId()).toBe('gdrive');
  });

  it('the remote kill switch hides iCloud and falls back to Drive', () => {
    setICloudKilled(true);
    try {
      expect(iCloud.isConfigured()).toBe(false);
      expect(defaultProviderId()).toBe('gdrive');
    } finally {
      setICloudKilled(false);
    }
  });

  it('Android stays on Drive even if a module answered', () => {
    h.os = 'android';
    expect(iCloud.isConfigured()).toBe(false);
    expect(defaultProviderId()).toBe('gdrive');
    expect(restoreOrder()).toEqual(['gdrive']);
  });

  it('an unreachable container is configured but not usable: connect says no, auth fails', async () => {
    h.reachable = false;
    expect(await iCloud.connect()).toBeNull();
    const error = await iCloud.ensureValid(TOKENS).catch((e: unknown) => e);
    expect(isAuthFailure(error)).toBe(true);
  });

  it('a signed-in, reachable container connects with ambient tokens', async () => {
    expect(await iCloud.connect()).not.toBeNull();
    expect(iCloud.ambient?.()).not.toBeNull();
    h.signedIn = false;
    expect(iCloud.ambient?.()).toBeNull();
  });
});

describe('the provider interface', () => {
  it('puts, finds, lists, reads and removes a blob', async () => {
    const p = providerFor('icloud');
    const put = await p.put(TOKENS, 'a.json', '{"x":1}', null);
    expect(put).toMatchObject({ name: 'a.json', size: 7 });
    const found = await p.find(TOKENS, 'a.json');
    expect(found?.remoteId).toBe(put.remoteId);
    expect(await p.read(TOKENS, put.remoteId)).toBe('{"x":1}');
    const second = await p.put(TOKENS, 'a.json', '{"x":2}', put.remoteId);
    expect(await p.read(TOKENS, second.remoteId)).toBe('{"x":2}');
    await p.remove(TOKENS, second.remoteId);
    expect(await p.find(TOKENS, 'a.json')).toBeNull();
  });

  it('commit atomically replaces the canonical file', async () => {
    const p = providerFor('icloud');
    const staged = await p.put(TOKENS, 'b.pending', 'new', null);
    const old = await p.put(TOKENS, 'b.json', 'old', null);
    const stored = await p.commit!(TOKENS, staged.remoteId, 'b.json');
    expect(stored).toMatchObject({ remoteId: staged.remoteId, name: 'b.json' });
    expect(h.icloud.get('b.json')!.content).toBe('new');
    expect(h.icloud.has('b.pending')).toBe(false);
    // The engine then deletes the previous generation by its old id: it must
    // not take the freshly committed backup with it.
    await p.remove(TOKENS, old.remoteId);
    expect(h.icloud.get('b.json')!.content).toBe('new');
  });

  it('a missing file: find is null, read rejects, remove is a success', async () => {
    const p = providerFor('icloud');
    expect(await p.find(TOKENS, 'nope.json')).toBeNull();
    await expect(p.read(TOKENS, 'nope.json')).rejects.toBeTruthy();
    await expect(p.remove(TOKENS, 'nope.json')).resolves.toBeUndefined();
  });

  it('a full iCloud becomes the quota error the failure screen understands', async () => {
    h.failWith = { op: 'write', code: 'E_ICLOUD_QUOTA' };
    const error = await providerFor('icloud')
      .put(TOKENS, 'a.json', 'x', null)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CloudHttpError);
    expect((error as InstanceType<typeof CloudHttpError>).code).toBe('quota');
  });

  it('a signed-out native error is an auth failure, other errors pass through', async () => {
    h.failWith = { op: 'read', code: 'E_ICLOUD_SIGNED_OUT' };
    h.icloud.set('a.json', { content: 'x', modifiedAt: 1 });
    const auth = await providerFor('icloud')
      .read(TOKENS, 'a.json')
      .catch((e: unknown) => e);
    expect(isAuthFailure(auth)).toBe(true);
    h.failWith = { op: 'read', code: 'E_ICLOUD_IO' };
    const io = await providerFor('icloud')
      .read(TOKENS, 'a.json')
      .catch((e: unknown) => e);
    expect(isAuthFailure(io)).toBe(false);
  });
});

describe('the engine on iCloud', () => {
  it('seals a backup that decrypts after the round trip, with nothing readable in the file', async () => {
    expect((await run(BackupTier.Standard, [row('a'), row('b')])).ok).toBe(true);
    expect(h.icloud.get(BLOB)!.content).not.toContain('secret-note-xyz');
    const result = await scan();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.restore.map((r) => r.id)).toEqual(['a', 'b']);
    expect(h.icloud.has(`${BLOB}.pending`)).toBe(false);
  });

  it('Standard: the key is escrowed in the container and a new phone restores with no prompt', async () => {
    await run(BackupTier.Standard);
    expect(h.icloud.has(ESCROW)).toBe(true);
    newPhone();
    expect(await loadRecoveryKey(OWNER)).toBeNull();
    const result = await scan();
    expect(result.ok).toBe(true);
    // And the phone has adopted the key, so it can back up from here.
    expect(await loadRecoveryKey(OWNER)).not.toBeNull();
  });

  it('Extra: never escrows, and a new phone is asked for the key', async () => {
    await saveRecoveryKey(OWNER, parseRecoveryKey('11'.repeat(32))!);
    expect((await run(BackupTier.Extra)).ok).toBe(true);
    expect(h.icloud.has(ESCROW)).toBe(false);
    newPhone();
    const result = await scan();
    expect(result).toMatchObject({ ok: false, refusal: 'needs-key' });
  });

  it('a corrupt blob does not restore and does not delete anything', async () => {
    await run(BackupTier.Standard);
    h.icloud.set(BLOB, { content: '{not json', modifiedAt: 1 });
    const outcome = await scan().catch((e: unknown) => e);
    expect(outcome).not.toMatchObject({ ok: true });
    expect(h.icloud.has(BLOB)).toBe(true);
    expect(h.icloud.has(ESCROW)).toBe(true);
  });

  it('nothing in iCloud and nothing in Drive is "no backup"', async () => {
    expect(await scan()).toMatchObject({ ok: false, refusal: 'no-backup' });
  });

  it('a full iCloud fails the run and leaves the previous backup intact', async () => {
    await run(BackupTier.Standard, [row('a')]);
    const before = h.icloud.get(BLOB)!.content;
    h.failWith = { op: 'write', code: 'E_ICLOUD_QUOTA' };
    const outcome = await run(BackupTier.Standard, [row('a'), row('b')]).catch((e: unknown) => e);
    // The engine rethrows; the failure screen reads `code` to say "iCloud is full".
    expect((outcome as InstanceType<typeof CloudHttpError>).code).toBe('quota');
    expect(h.icloud.get(BLOB)!.content).toBe(before);
  });

  it('signing out of iCloud turns a restore into an auth refusal, not a crash', async () => {
    await run(BackupTier.Standard);
    h.reachable = false;
    expect(await scan()).toMatchObject({ ok: false, refusal: 'auth' });
  });
});

describe('restore order', () => {
  it('asks iCloud first, then Drive', () => {
    expect(restoreOrder()).toEqual(['icloud', 'gdrive']);
  });

  it('skips iCloud when signed out', () => {
    h.signedIn = false;
    expect(restoreOrder()).toEqual(['gdrive']);
  });

  it('does not touch Drive when iCloud has the backup', async () => {
    await run(BackupTier.Standard);
    h.driveFinds = 0;
    expect((await scan()).ok).toBe(true);
    expect(h.driveFinds).toBe(0);
  });

  it('falls back to a Drive backup when iCloud has none', async () => {
    // Make a backup, then move it (and the key beside it) to Drive.
    await run(BackupTier.Standard, [row('from-drive')]);
    for (const name of [BLOB, ESCROW]) {
      h.drive.set(name, { remoteId: name, content: h.icloud.get(name)!.content });
      h.icloud.delete(name);
    }
    await saveTokens('gdrive', OWNER, TOKENS);
    newPhone();
    const result = await scan();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.restore.map((r) => r.id)).toEqual(['from-drive']);
  });

  it('does not fall past a real answer such as needs-key', async () => {
    await saveRecoveryKey(OWNER, parseRecoveryKey('11'.repeat(32))!);
    await run(BackupTier.Extra);
    newPhone();
    h.driveFinds = 0;
    expect(await scan()).toMatchObject({ ok: false, refusal: 'needs-key' });
    expect(h.driveFinds).toBe(0);
  });
});
