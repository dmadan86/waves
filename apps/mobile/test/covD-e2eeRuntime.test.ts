/**
 * E2EE runtime wiring: device registration / revocation, the v3 flag cache,
 * key rotation and its durable announcements, account switching and the
 * backup bridge. The real deviceKey module runs over an in-memory keystore;
 * only the network (backend), storage and the heavy mailbox/space modules are
 * stand-ins whose calls are asserted.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { e2ee, emptyMirror, SyncTable } from '@waves/core';

type Res = { data: unknown; error: unknown };
const s = vi.hoisted(() => ({
  secure: new Map<string, string>(),
  async: new Map<string, string>(),
  session: true as boolean,
  // table -> (eq value) -> response
  tables: {} as Record<string, (v: unknown) => Res | Promise<Res>>,
  rpc: vi.fn(async (..._a: unknown[]) => ({ data: null, error: null }) as Res),
  authedRpc: vi.fn(async (..._a: unknown[]) => ({ data: 'dev-new', error: null }) as Res),
  report: vi.fn(),
  mirror: null as unknown,
  queue: [] as unknown[],
  wipeE2ee: vi.fn(async () => undefined),
  readE2eeRecords: vi.fn(async () => [] as unknown[]),
  readE2eeOutbox: vi.fn(async () => [] as unknown[]),
  engine: {} as Record<string, unknown>,
  bridge: {} as Record<string, unknown>,
  mbOpts: null as null | Record<string, any>,
  mb: {} as Record<string, any>,
  dirListener: null as null | ((g: string, k: string) => void),
  space: null as null | Record<string, any>,
  spaceArgs: [] as unknown[],
}));

vi.mock('expo-crypto', () => ({
  randomUUID: () => 'uuid-1',
  getRandomBytes: (n: number) => globalThis.crypto.getRandomValues(new Uint8Array(n)),
}));
vi.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'afu',
  getItemAsync: async (k: string) => s.secure.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => void s.secure.set(k, v),
  deleteItemAsync: async (k: string) => void s.secure.delete(k),
}));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getAllKeys: async () => [...s.async.keys()],
    getItem: async (k: string) => s.async.get(k) ?? null,
    setItem: async (k: string, v: string) => void s.async.set(k, v),
    removeItem: async (k: string) => void s.async.delete(k),
    removeMany: async (keys: string[]) => keys.forEach((k) => s.async.delete(k)),
  },
}));
vi.mock('@/data/types', () => ({
  displayName: (m: { ghost_name?: string | null }) => m.ghost_name ?? 'Member',
}));
vi.mock('@/lib/observability', () => ({ reportHandled: s.report }));
vi.mock('@/lib/backend', () => {
  const from = (table: string) => {
    let val: unknown;
    const q = {
      select: () => q,
      eq: (_c: string, v: unknown) => {
        val = v;
        return q;
      },
      maybeSingle: async () =>
        s.tables[table] ? s.tables[table](val) : { data: null, error: null },
    };
    return q;
  };
  return {
    authedRpc: s.authedRpc,
    backend: {
      auth: {
        getSession: async () => ({ data: { session: s.session ? { access_token: 't' } : null } }),
      },
      from,
      rpc: (...a: unknown[]) => s.rpc(...a),
    },
  };
});
vi.mock('@/sync/engine', () => {
  s.engine = {
    localStore: {
      wipeE2ee: s.wipeE2ee,
      readE2eeRecords: s.readE2eeRecords,
      readE2eeOutbox: s.readE2eeOutbox,
    },
    getState: () => ({ mirror: s.mirror, queue: s.queue }),
  };
  return { syncEngine: s.engine };
});
vi.mock('@/lib/backup/coupleBridge', () => ({ coupleBridge: s.bridge }));
vi.mock('../src/e2ee/mailbox', () => ({
  createMailbox: (opts: Record<string, any>) => {
    s.mbOpts = opts;
    const listeners = new Set<() => void>();
    s.mb = {
      notices: {
        load: vi.fn(async () => undefined),
        clear: vi.fn(),
        subscribe: (l: () => void) => (listeners.add(l), () => listeners.delete(l)),
        version: 0,
        list: vi.fn((g: string) => [{ groupId: g, deviceId: 'd' }]),
        dismiss: vi.fn(async () => undefined),
      },
      sync: vi.fn(async () => 3),
      forgetDevices: vi.fn(),
      v3Enabled: () => opts.v3Enabled(),
      failedOutboxGroups: vi.fn(async () => [{ groupId: 'g', reason: 'gone' }]),
      onDirectoryChange: (l: (g: string, k: string) => void) => {
        s.dirListener = l;
        return () => undefined;
      },
      getDirectory: vi.fn(async () => null),
      publishControlOp: vi.fn(async () => undefined),
      flushOutbox: vi.fn(async () => undefined),
      requestResync: vi.fn(async () => undefined),
    };
    return s.mb;
  },
}));
vi.mock('../src/e2ee/space', () => ({
  E2eeSpace: class {
    version = 1;
    onOutbox?: () => void;
    constructor(...args: unknown[]) {
      s.spaceArgs = args;
      s.space = this as never;
    }
    load = vi.fn(async () => undefined);
    clear = vi.fn();
    drain = vi.fn(async () => undefined);
    retire = vi.fn(async () => undefined);
    restoreCouple = vi.fn(async () => undefined);
    subscribe = () => () => undefined;
    records = vi.fn((g: string) => [{ id: `${g}-r` }]);
    groupIds = vi.fn(() => ['g1']);
    liveGroupIds = vi.fn(() => ['g1', 'g2']);
    formerGroups = vi.fn(() => [{ groupId: 'old' }]);
    backupCouple = vi.fn(() => [{ groupId: 'g1' }]);
    snapshot = vi.fn(() => [
      { fields: { a: ['x', '1700:0:a'], b: ['y', 'bad'] }, deleted: '1800:0:z' },
      { fields: { c: ['z', '1650:1:b'] }, deleted: null },
    ]);
  },
}));

const PROFILE = 'p1';
const devKey = `waves.e2ee.device-id.${PROFILE}`;
const flagOn = { key: 'e2ee_kv3', enabled: true, rollout_percent: 100, variants: ['on', 'also'] };

function setGroups() {
  const m = emptyMirror() as { tables: Record<string, Record<string, unknown>> };
  m.tables[SyncTable.Groups] = {
    g1: { id: 'g1', group_id: 'g1', name: 'Home', type: 'couple', archived_at: null },
    g2: { id: 'g2', group_id: 'g2', name: 'Flat', type: 'home', archived_at: null },
    g3: { id: 'g3', group_id: 'g3', name: 'Trip', type: 'trip', archived_at: null },
    g4: { id: 'g4', group_id: 'g4', name: 'Gone', type: 'couple', archived_at: '2024' },
  };
  m.tables[SyncTable.GroupMembers] = {
    m1: { id: 'm1', group_id: 'g1', ghost_name: 'Asha', role: 'admin', left_at: null },
    m2: { id: 'm2', group_id: 'g1', ghost_name: 'Ravi', role: 'member', left_at: '2024' },
  };
  s.mirror = m;
}

async function load() {
  vi.resetModules();
  return import('../src/e2ee/runtime');
}

vi.setConfig({ testTimeout: 90_000 });

beforeEach(() => {
  s.secure.clear();
  s.async.clear();
  s.session = true;
  s.tables = {};
  s.queue = [];
  s.rpc.mockClear();
  s.authedRpc.mockReset();
  s.authedRpc.mockImplementation(async () => ({ data: 'dev-new', error: null }));
  s.report.mockClear();
  s.wipeE2ee.mockClear();
  s.readE2eeRecords.mockReset();
  s.readE2eeRecords.mockResolvedValue([]);
  for (const k of Object.keys(s.bridge)) delete s.bridge[k];
  setGroups();
});

describe('module wiring', () => {
  it('feeds the space and mailbox with the mirror view and the bridge with backup hooks', async () => {
    const rt = await load();
    const opts = s.mbOpts!;
    expect(opts.groups()).toEqual(['g1', 'g2']);
    expect(rt.getTrustGroupIds()).toEqual(['g1', 'g2']);
    expect(opts.groupName('g2')).toBe('Flat');
    expect(opts.groupName('nope')).toBe('');
    expect(opts.groupMembers('g1')).toEqual({ m1: ['Asha', 0], m2: ['Ravi', 1] });
    expect(opts.directoryMembers('g1')).toEqual([
      { memberId: 'm1', admin: true, active: true },
      { memberId: 'm2', admin: false, active: false },
    ]);
    expect(opts.owner()).toBeNull();
    expect(opts.isCurrent()).toBe(false);
    expect(opts.randomBytes(4)).toHaveLength(4);
    expect(typeof opts.now()).toBe('number');
    expect(await opts.v3Enabled()).toBe(false);
    await opts.meta.set('k', 'v');
    expect(await opts.meta.get('k')).toBe('v');
    expect(s.async.get('waves.e2ee.meta.k')).toBe('v');

    // Space constructor hooks.
    const clock = s.spaceArgs[1] as { now: () => number; newId: () => string };
    expect(clock.newId()).toBe('uuid-1');
    expect(typeof clock.now()).toBe('number');
    expect((s.spaceArgs[2] as () => unknown)()).toBeNull();

    // A dropped group is retired with its members.
    await (s.engine.beforeGroupDropped as (g: string, n: string) => Promise<void>)('g1', 'Home');
    expect(s.space!.retire).toHaveBeenCalledWith('g1', 'Home', expect.any(Function), {
      m1: ['Asha', 0],
      m2: ['Ravi', 1],
    });
    expect(s.space!.retire.mock.calls[0][2]()).toBe(true);

    // A local write flushes the outbox.
    s.space!.onOutbox!();
    await new Promise((r) => setTimeout(r, 0));
    expect(s.mb.flushOutbox).toHaveBeenCalled();

    // Backup bridge.
    expect((s.bridge.backup as () => unknown)()).toEqual([{ groupId: 'g1' }]);
    expect(s.space!.backupCouple).toHaveBeenCalledWith(opts.groupName);
    expect((s.bridge.count as () => number)()).toBe(2);
    expect((s.bridge.formerCount as () => number)()).toBe(1);
    s.readE2eeOutbox.mockResolvedValueOnce([1, 2]);
    expect(await (s.bridge.risk as () => Promise<unknown>)()).toEqual({
      outboxCount: 2,
      lastLocalChangeAt: 1800,
    });
    s.space!.snapshot.mockReturnValueOnce([]);
    expect(await (s.bridge.risk as () => Promise<unknown>)()).toEqual({
      outboxCount: 0,
      lastLocalChangeAt: null,
    });
    expect(rt.coupleRecordCount()).toBe(2);
    expect(await rt.getE2eeOutboxFailures()).toEqual([{ groupId: 'g', reason: 'gone' }]);
    expect(rt.getActiveMailbox()).toBe(s.mb);
    expect(rt.hasCoupleSpace()).toBe(false);
    await rt.dismissPhoneNotice('d9');
    expect(s.mb.notices.dismiss).toHaveBeenCalledWith('d9');
  });

  it('restores a couple backup, then asks each live group for a resync', async () => {
    const rt = await load();
    await rt.restoreCoupleFromBackup([{ groupId: 'g1' }] as never);
    expect(s.space!.restoreCouple).toHaveBeenCalledWith(
      [{ groupId: 'g1' }],
      ['g1', 'g2'],
      expect.any(Function),
    );
    expect(s.mb.requestResync.mock.calls.map((c: unknown[]) => c[0])).toEqual(['g1', 'g2']);

    s.mb.requestResync.mockClear();
    await rt.restoreCoupleFromBackup([], () => false);
    expect(s.mb.requestResync).not.toHaveBeenCalled();

    // Cancelled mid-way: the restore lands but no resync is asked.
    let calls = 0;
    await rt.restoreCoupleFromBackup([], () => ++calls < 2);
    expect(s.mb.requestResync).not.toHaveBeenCalled();
  });

  it('syncE2ee coalesces concurrent rounds and turns failure into 0', async () => {
    const rt = await load();
    const a = rt.syncE2ee();
    const b = rt.syncE2ee();
    expect(a).toBe(b);
    expect(await a).toBe(3);
    s.mb.sync.mockRejectedValueOnce(new Error('offline'));
    expect(await rt.syncE2ee()).toBe(0);
  });
});

describe('ensureDeviceId', () => {
  it('rejects without a profile, and when the device was revoked', async () => {
    const rt = await load();
    await expect(rt.ensureDeviceId()).rejects.toThrow('verified profile id');
    s.async.set(`waves.e2ee.revoked.${PROFILE}`, '1');
    // Not the active profile: the session check fires first.
    await expect(rt.ensureDeviceId(PROFILE)).rejects.toThrow('session changed');
    await rt.startE2ee(PROFILE);
    await expect(rt.ensureDeviceId(PROFILE)).rejects.toThrow('was revoked');
  });

  it('registers a new device, replaces the install’s previous id and stores it', async () => {
    const rt = await load();
    s.secure.set(`waves.e2ee.install-device.${PROFILE}`, 'dev-old');
    await rt.startE2ee(PROFILE);
    expect(s.authedRpc).toHaveBeenCalledWith('waves_register_device', {
      p_public_key: expect.stringMatching(/^\\x[0-9a-f]{64}$/),
    });
    expect(s.rpc).toHaveBeenCalledWith('waves_replace_device', {
      p_old: 'dev-old',
      p_new: 'dev-new',
    });
    expect(s.async.get(devKey)).toBe('dev-new');
    expect(s.secure.get(`waves.e2ee.install-device.${PROFILE}`)).toBe('dev-new');
    expect(s.mb.sync).toHaveBeenCalled();
    expect(rt.getActiveE2eeProfileId()).toBe(PROFILE);
    expect(rt.hasCoupleSpace()).toBe(true);
    // Known in memory now: no second registration.
    s.authedRpc.mockClear();
    s.tables.e2ee_devices = (id) => ({ data: { id }, error: null });
    expect(await rt.ensureDeviceId()).toBe('dev-new');
    expect(s.authedRpc).not.toHaveBeenCalled();
  });

  it('a registration error surfaces; startE2ee swallows it', async () => {
    const rt = await load();
    s.authedRpc.mockResolvedValue({ data: null, error: new Error('rpc down') });
    await rt.startE2ee(PROFILE);
    await expect(rt.ensureDeviceId(PROFILE)).rejects.toThrow('rpc down');
  });

  it('a stored id the server no longer has marks the device revoked', async () => {
    const rt = await load();
    await rt.startE2ee(PROFILE);
    s.async.set(devKey, 'dev-stored');
    s.tables.e2ee_devices = () => ({ data: null, error: null });
    await expect(rt.ensureDeviceId(PROFILE)).rejects.toThrow('was revoked');
    expect(s.async.get(`waves.e2ee.revoked.${PROFILE}`)).toBe('1');
    expect(s.async.get('waves.e2ee.meta.device-revoked:dev-stored')).toBe('1');

    // Explicit recovery clears every marker.
    await rt.clearDeviceRevoked(PROFILE);
    expect(s.async.has(`waves.e2ee.revoked.${PROFILE}`)).toBe(false);
    expect(s.async.has('waves.e2ee.meta.device-revoked:dev-stored')).toBe(false);
    expect(s.async.has(devKey)).toBe(false);
    await rt.clearDeviceRevoked('nobody');
  });

  it('a stored id already marked revoked is refused without a lookup', async () => {
    const rt = await load();
    await rt.startE2ee(PROFILE);
    s.async.set(devKey, 'dev-x');
    s.async.set('waves.e2ee.meta.device-revoked:dev-x', '1');
    const lookup = vi.fn(() => ({ data: { id: 'dev-x' }, error: null }));
    s.tables.e2ee_devices = lookup;
    await expect(rt.ensureDeviceId(PROFILE)).rejects.toThrow('was revoked');
    expect(lookup).not.toHaveBeenCalled();
  });

  it('a stored id needs a signed-in session, and a lookup error propagates', async () => {
    const rt = await load();
    await rt.startE2ee(PROFILE);
    s.async.set(devKey, 'dev-s');
    s.session = false;
    await expect(rt.ensureDeviceId(PROFILE)).rejects.toThrow('session not ready');
    s.session = true;
    s.tables.e2ee_devices = () => ({ data: null, error: new Error('lookup failed') });
    await expect(rt.ensureDeviceId(PROFILE)).rejects.toThrow('lookup failed');
  });

  it('a stored, live id registers v3 capabilities when the flag is on', async () => {
    const rt = await load();
    s.tables.feature_flags = () => ({ data: flagOn, error: null });
    s.async.set(devKey, 'dev-live');
    s.tables.e2ee_devices = (id) => ({ data: { id, public_key: 'other' }, error: null });
    s.authedRpc.mockImplementation(async (name: unknown) =>
      name === 'waves_register_device'
        ? { data: 'dev-live', error: null }
        : { data: null, error: null },
    );
    await rt.startE2ee(PROFILE);
    expect(s.authedRpc).toHaveBeenCalledWith('waves_set_device_caps', {
      p_device: 'dev-live',
      p_kv: 3,
      p_sig_key: expect.stringMatching(/^\\x[0-9a-f]{64}$/),
    });
    expect(await s.mbOpts!.v3Enabled()).toBe(true);
  });

  it('a capability error on a stored id propagates (registration retries next time)', async () => {
    const rt = await load();
    s.tables.feature_flags = () => ({ data: flagOn, error: null });
    await rt.startE2ee(PROFILE);
    s.async.set(devKey, 'dev-c');
    s.tables.e2ee_devices = (id) => ({ data: { id }, error: null });
    s.authedRpc.mockImplementation(async () => ({ data: null, error: new Error('caps') }));
    await expect(rt.ensureDeviceId(PROFILE)).rejects.toThrow('caps');
  });

  it('a newly registered id that was revoked earlier is refused', async () => {
    const rt = await load();
    s.async.set('waves.e2ee.meta.device-revoked:dev-new', '1');
    await rt.startE2ee(PROFILE);
    // Startup swallowed it but recorded the revocation.
    expect(s.async.get(`waves.e2ee.revoked.${PROFILE}`)).toBe('1');
  });
});

describe('device status and v3 flag', () => {
  it('deviceStatus reports live/missing devices and refuses anonymous reads', async () => {
    const rt = await load();
    await rt.startE2ee(PROFILE);
    s.tables.e2ee_devices = (id) => ({ data: id === 'live' ? { id } : null, error: null });
    expect(await s.mbOpts!.deviceStatus('live')).toBe(true);
    expect(await s.mbOpts!.deviceStatus('gone')).toBe(false);
    s.tables.e2ee_devices = () => ({ data: null, error: new Error('db') });
    await expect(s.mbOpts!.deviceStatus('x')).rejects.toThrow('db');
    s.session = false;
    await expect(s.mbOpts!.deviceStatus('x')).rejects.toThrow('session not ready');
    s.session = true;
    // The account changes during the lookup.
    s.tables.e2ee_devices = () => {
      rt.stopE2ee();
      return { data: { id: 'x' }, error: null };
    };
    await expect(s.mbOpts!.deviceStatus('x')).rejects.toThrow('session changed');
  });

  it('captureCurrent and captureE2eeOwner go stale after a switch', async () => {
    const rt = await load();
    await rt.startE2ee(PROFILE);
    const cur = s.mbOpts!.captureCurrent();
    const own = rt.captureE2eeOwner(PROFILE);
    expect(cur()).toBe(true);
    expect(own()).toBe(true);
    expect(s.mbOpts!.isCurrent()).toBe(true);
    expect(s.mbOpts!.owner()).toBe(PROFILE);
    rt.stopE2ee();
    expect(cur()).toBe(false);
    expect(own()).toBe(false);
  });

  it('flag: a read error or missing row keeps the legacy path; the answer is cached', async () => {
    const rt = await load();
    await rt.startE2ee(PROFILE);
    const flag = vi.fn(() => ({ data: null, error: new Error('x') }));
    s.tables.feature_flags = flag;
    await rt.startE2ee(PROFILE); // resets the cache
    expect(await s.mbOpts!.v3Enabled()).toBe(false);
    const n = flag.mock.calls.length;
    expect(await s.mbOpts!.v3Enabled()).toBe(false);
    expect(flag.mock.calls.length).toBe(n);
    s.tables.feature_flags = () => {
      throw new Error('boom');
    };
    await rt.startE2ee(PROFILE);
    expect(await s.mbOpts!.v3Enabled()).toBe(false);
    s.tables.feature_flags = () => ({ data: { ...flagOn, enabled: false }, error: null });
    await rt.startE2ee(PROFILE);
    expect(await s.mbOpts!.v3Enabled()).toBe(false);
  });
});

describe('startE2ee ownership', () => {
  it('wipes the previous owner’s data and drops replay-counter leftovers', async () => {
    const rt = await load();
    s.async.set('waves.e2ee.owner', 'someone-else');
    s.async.set('waves.e2ee.meta.ctr:1', '5');
    s.async.set('waves.e2ee.meta.fetched', 'x');
    await rt.startE2ee(PROFILE);
    expect(s.wipeE2ee).toHaveBeenCalled();
    expect(s.async.get('waves.e2ee.owner')).toBe(PROFILE);
    expect(s.async.has('waves.e2ee.meta.ctr:1')).toBe(false);
    expect(s.async.has('waves.e2ee.meta.fetched')).toBe(false);
    expect(s.async.get('waves.auth.last-profile-id')).toBe(PROFILE);
  });

  it('legacy records with no owner are kept only for the last signed-in profile', async () => {
    const rt = await load();
    s.readE2eeRecords.mockResolvedValue([{ id: 'r' }]);
    s.async.set('waves.auth.last-profile-id', 'other');
    s.async.set('waves.e2ee.meta.fetched', 'x');
    await rt.startE2ee(PROFILE);
    expect(s.wipeE2ee).toHaveBeenCalledTimes(1);
    expect(s.async.has('waves.e2ee.meta.fetched')).toBe(false);

    const rt2 = await load();
    s.wipeE2ee.mockClear();
    s.async.delete('waves.e2ee.owner');
    s.async.set('waves.auth.last-profile-id', PROFILE);
    await rt2.startE2ee(PROFILE);
    expect(s.wipeE2ee).not.toHaveBeenCalled();
    expect(s.async.get('waves.e2ee.owner')).toBe(PROFILE);
  });

  it('a second start supersedes the first before it hydrates', async () => {
    const rt = await load();
    const first = rt.startE2ee('a');
    const second = rt.startE2ee('b');
    await Promise.all([first, second]);
    expect(rt.getActiveE2eeProfileId()).toBe('b');
  });

  it('stop clears meta except device revocations; drain waits for the running round', async () => {
    const rt = await load();
    await rt.startE2ee(PROFILE);
    s.async.set('waves.e2ee.meta.notices', 'n');
    s.async.set('waves.e2ee.meta.device-revoked:z', '1');
    rt.stopE2ee();
    await new Promise((r) => setTimeout(r, 0));
    // The next start waits on the cleanup.
    await rt.startE2ee(PROFILE);
    expect(s.async.has('waves.e2ee.meta.notices')).toBe(false);
    expect(s.async.get('waves.e2ee.meta.device-revoked:z')).toBe('1');
    expect(s.mb.notices.clear).toHaveBeenCalled();

    let release!: (n: number) => void;
    s.mb.sync.mockImplementationOnce(() => new Promise<number>((r) => (release = r)));
    const round = rt.syncE2ee();
    await new Promise((r) => setTimeout(r, 0));
    let drained = false;
    const drain = (s.engine.beforeE2eeWipe as () => Promise<void>)().then(() => (drained = true));
    await new Promise((r) => setTimeout(r, 0));
    expect(drained).toBe(false);
    release(1);
    await round;
    await drain;
    expect(drained).toBe(true);
    expect(s.space!.drain).toHaveBeenCalled();
    expect(rt.getActiveE2eeProfileId()).toBeNull();
  });
});

describe('key rotation', () => {
  async function adopted(deviceId: string, opts: { trusted?: boolean; epoch?: number } = {}) {
    return {
      epoch: opts.epoch ?? 4,
      hasAdopted: () => true,
      getDevice: (id: string) =>
        id === deviceId ? { active: true, trusted: opts.trusted ?? true } : undefined,
    };
  }

  it('is a no-op for a foreign profile or with the flag off, and purges when not due', async () => {
    const rt = await load();
    expect(await rt.rotateIfDue('nobody')).toBe(false);
    await rt.startE2ee(PROFILE);
    expect(await rt.rotateIfDue(PROFILE)).toBe(false);
    s.tables.feature_flags = () => ({ data: flagOn, error: null });
    await rt.startE2ee(PROFILE);
    s.authedRpc.mockClear();
    expect(await rt.rotateIfDue(PROFILE)).toBe(false);
    expect(s.authedRpc).not.toHaveBeenCalledWith('waves_rotate_device_key', expect.anything());
    expect(s.secure.has(`waves.e2ee.keyring.v3.${PROFILE}`)).toBe(true);
  });

  it('rotates after a member is removed, announcing the new key to each adopted group', async () => {
    const rt = await load();
    s.tables.feature_flags = () => ({ data: flagOn, error: null });
    s.tables.e2ee_devices = (id) => ({ data: { id, public_key: 'stale' }, error: null });
    await rt.startE2ee(PROFILE);
    const before = JSON.parse(s.secure.get(`waves.e2ee.keyring.v3.${PROFILE}`)!).current;

    s.mb.getDirectory.mockImplementation(async (g: string) =>
      g === 'g1' ? adopted('dev-new') : adopted('dev-new', { trusted: false }),
    );
    s.authedRpc.mockClear();
    const later = Date.now() + 2 * 24 * 60 * 60 * 1000;
    const p = rt.rotateIfDue(PROFILE, later, true);
    expect(rt.rotateIfDue(PROFILE, later, true)).toBe(p); // serialized
    expect(await p).toBe(true);

    expect(s.authedRpc).toHaveBeenCalledWith('waves_rotate_device_key', {
      p_device: 'dev-new',
      p_new_public_key: expect.stringMatching(/^\\x/),
      p_new_sig_key: expect.stringMatching(/^\\x/),
    });
    const ring = JSON.parse(s.secure.get(`waves.e2ee.keyring.v3.${PROFILE}`)!);
    expect(ring.current).not.toBe(before);
    expect(ring.previous).toBe(before);
    // Only g1 (trusted) got an announcement; it was published and cleared.
    expect(s.mb.publishControlOp).toHaveBeenCalledTimes(1);
    const [g, op] = s.mb.publishControlOp.mock.calls[0];
    expect(g).toBe('g1');
    expect(op).toMatchObject({ kind: 'key_rotate', deviceId: 'dev-new', epoch: 5, kv: 3 });
    expect(s.secure.has(`waves.e2ee.rotation.v1.${PROFILE}`)).toBe(false);
    expect(s.secure.has(`waves.e2ee.rotation-announcements.v1.${PROFILE}`)).toBe(false);
  });

  it('a rotation RPC or lookup error leaves the pending rotation for the next run', async () => {
    const rt = await load();
    s.tables.feature_flags = () => ({ data: flagOn, error: null });
    s.tables.e2ee_devices = (id) => ({ data: { id, public_key: 'stale' }, error: null });
    await rt.startE2ee(PROFILE);
    s.authedRpc.mockImplementation(async (name: unknown) =>
      name === 'waves_rotate_device_key'
        ? { data: null, error: new Error('rotate failed') }
        : { data: null, error: null },
    );
    const later = Date.now() + 91 * 24 * 60 * 60 * 1000;
    await expect(rt.rotateIfDue(PROFILE, later)).rejects.toThrow('rotate failed');
    expect(s.secure.has(`waves.e2ee.rotation.v1.${PROFILE}`)).toBe(true);

    // Resume: the server already has the pending key, so no RPC; the marker clears.
    const pending = JSON.parse(s.secure.get(`waves.e2ee.rotation.v1.${PROFILE}`)!);
    const bytes = Uint8Array.from(atob(pending.privateKey), (c) => c.charCodeAt(0));
    const pair = e2ee.generateDeviceKeyPair(() => bytes);
    const hex = Array.from(pair.publicKey, (b) => b.toString(16).padStart(2, '0')).join('');
    s.tables.e2ee_devices = (id) => ({ data: { id, public_key: `\\x${hex}` }, error: null });
    s.authedRpc.mockClear();
    expect(await rt.rotateIfDue(PROFILE, later)).toBe(true);
    expect(s.authedRpc).not.toHaveBeenCalledWith('waves_rotate_device_key', expect.anything());
    expect(s.secure.has(`waves.e2ee.rotation.v1.${PROFILE}`)).toBe(false);

    s.tables.e2ee_devices = () => ({ data: null, error: new Error('lookup') });
    await expect(rt.rotateIfDue(PROFILE, later + 200 * 86400000)).rejects.toThrow('lookup');
  });

  it('re-signs a durable announcement at the directory’s newer epoch before publishing', async () => {
    const rt = await load();
    s.tables.feature_flags = () => ({ data: flagOn, error: null });
    await rt.startE2ee(PROFILE);
    const seed = globalThis.crypto.getRandomValues(new Uint8Array(32));
    const op = e2ee.signDirectoryOp(
      {
        kind: 'key_rotate',
        deviceId: 'dev-new',
        x25519Key: new Uint8Array(32).fill(1),
        sigKey: new Uint8Array(32).fill(2),
        kv: 3,
      },
      'g1',
      2,
      'dev-new',
      seed,
    );
    const enc = (v: unknown): unknown =>
      v instanceof Uint8Array
        ? { __e2eeBytes: btoa(String.fromCharCode(...v)) }
        : v && typeof v === 'object'
          ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)]))
          : v;
    s.secure.set(
      `waves.e2ee.rotation-announcements.v1.${PROFILE}`,
      JSON.stringify([
        { groupId: 'g1', op: enc(op), oldPrivateKey: btoa(String.fromCharCode(...seed)) },
        { groupId: 'g2', op: enc({ ...op, groupId: 'g2' }), oldPrivateKey: btoa('x'.repeat(32)) },
      ]),
    );
    s.mb.getDirectory.mockImplementation(async (g: string) => (g === 'g1' ? { epoch: 7 } : null));
    expect(await rt.rotateIfDue(PROFILE)).toBe(false);
    const published = s.mb.publishControlOp.mock.calls.map((c: unknown[]) => [
      c[0],
      (c[1] as { epoch: number }).epoch,
    ]);
    expect(published).toEqual([
      ['g1', 8],
      ['g2', 2],
    ]);
    const g1 = s.mb.publishControlOp.mock.calls[0][1];
    expect(g1.signature).not.toEqual(op.signature);
    expect(s.secure.has(`waves.e2ee.rotation-announcements.v1.${PROFILE}`)).toBe(false);
  });

  it('a member_remove directory change triggers rotation and reports failure', async () => {
    const rt = await load();
    s.dirListener!('g1', 'member_remove'); // no active profile: ignored
    s.dirListener!('g1', 'member_add');
    await rt.startE2ee(PROFILE);
    s.tables.feature_flags = () => ({ data: flagOn, error: null });
    await rt.startE2ee(PROFILE);
    s.tables.e2ee_devices = () => ({ data: null, error: new Error('nope') });
    // Make the keyring old enough that a removal forces rotation.
    const ring = JSON.parse(s.secure.get(`waves.e2ee.keyring.v3.${PROFILE}`)!);
    ring.createdAt = Date.now() - 3 * 86400000;
    s.secure.set(`waves.e2ee.keyring.v3.${PROFILE}`, JSON.stringify(ring));
    const rt2 = await load();
    s.tables.feature_flags = () => ({ data: flagOn, error: null });
    await rt2.startE2ee(PROFILE);
    s.report.mockClear();
    s.dirListener!('g1', 'member_remove');
    await new Promise((r) => setTimeout(r, 20));
    expect(s.report).toHaveBeenCalledWith(expect.any(Error), 'e2ee.key-rotation');
    void rt;
  });
});

describe('hooks', () => {
  it('read the space and notices (server snapshot)', async () => {
    const rt = await load();
    const { createElement } = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const seen: unknown[] = [];
    function Probe() {
      seen.push(
        rt.useE2eeReady(PROFILE),
        rt.useE2eeRecords('g1'),
        rt.useE2eeRecords(),
        rt.useAllE2eeRecords(),
        rt.useFormerCouples(),
        rt.useNewPhoneNotices('g1'),
        rt.useNewPhoneNotices(),
      );
      return null;
    }
    renderToStaticMarkup(createElement(Probe));
    expect(seen).toEqual([
      false,
      [{ id: 'g1-r' }],
      [],
      [{ id: 'g1-r' }],
      [{ groupId: 'old' }],
      [{ groupId: 'g1', deviceId: 'd' }],
      [],
    ]);
  });
});
