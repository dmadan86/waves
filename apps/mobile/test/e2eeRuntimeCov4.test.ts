import { beforeEach, describe, expect, it, vi } from 'vitest';

import { captureE2eeOwner, getActiveE2eeProfileId, startE2ee, stopE2ee } from '../src/e2ee/runtime';

const state = vi.hoisted(() => ({
  values: new Map<string, string>(),
  mailboxSync: vi.fn(),
  loads: vi.fn(),
  clears: vi.fn(),
  drains: vi.fn(),
  localStore: { wipeE2ee: vi.fn(), readE2eeRecords: vi.fn(async () => []) },
}));
vi.mock('expo-crypto', () => ({
  randomUUID: () => 'uuid',
  getRandomBytes: (n: number) => new Uint8Array(n),
}));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getAllKeys: async () => [...state.values.keys()],
    getItem: async (k: string) => state.values.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      state.values.set(k, v);
    },
    removeMany: async (keys: string[]) => keys.forEach((k) => state.values.delete(k)),
  },
}));
vi.mock('@/data/types', () => ({ displayName: () => 'Member' }));
vi.mock('@/lib/observability', () => ({ reportHandled: vi.fn() }));
vi.mock('@/lib/backend', () => ({
  authedRpc: vi.fn(async () => ({ data: null, error: null })),
  backend: {
    auth: { getSession: async () => ({ data: { session: { access_token: 'token' } } }) },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
    }),
  },
}));
vi.mock('@/sync/engine', () => ({
  syncEngine: { localStore: state.localStore, beforeE2eeWipe: undefined },
}));
vi.mock('@/lib/backup/coupleBridge', () => ({ coupleBridge: {} }));
vi.mock('../src/e2ee/deviceKey', () => ({
  loadDeviceKey: vi.fn(),
  loadDeviceKeyring: vi.fn(),
  loadPendingRotation: vi.fn(),
  savePendingRotation: vi.fn(),
  clearPendingRotation: vi.fn(),
  loadPendingRotationAnnouncements: vi.fn(),
  savePendingRotationAnnouncements: vi.fn(),
  clearPendingRotationAnnouncement: vi.fn(),
  saveKeyring: vi.fn(),
  openWithDeviceKeys: vi.fn(),
  toBytea: vi.fn(),
  registerDevice: vi.fn(),
  registeredDeviceId: () => 'device-1',
  forgetDeviceId: vi.fn(),
  readInstallDevice: vi.fn(),
  writeInstallDevice: vi.fn(),
}));
vi.mock('../src/e2ee/mailbox', () => ({
  createMailbox: () => ({
    notices: { load: vi.fn(async () => undefined), clear: vi.fn() },
    sync: (...a: unknown[]) => state.mailboxSync(...a),
    forgetDevices: vi.fn(),
    v3Enabled: async () => false,
    failedOutboxGroups: async () => [],
    onDirectoryChange: () => () => undefined,
  }),
}));
vi.mock('../src/e2ee/space', () => ({
  E2eeSpace: class {
    load = (...a: unknown[]) => state.loads(...a);
    clear = (...a: unknown[]) => state.clears(...a);
    drain = (...a: unknown[]) => state.drains(...a);
    liveGroupIds = () => [];
    hasFormer = () => false;
    formerGroups = () => [];
    backupCouple = () => [];
    read = () => [];
    onDirectoryChange = () => () => undefined;
  },
}));

describe('E2EE runtime session ownership', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.values.clear();
    state.localStore.readE2eeRecords.mockResolvedValue([]);
    state.loads.mockResolvedValue(undefined);
    state.mailboxSync.mockResolvedValue(0);
  });
  it('hydrates one owner, invalidates the previous owner on account switch, and stops cleanly', async () => {
    await startE2ee('profile-a');
    expect(getActiveE2eeProfileId()).toBe('profile-a');
    const old = captureE2eeOwner('profile-a');
    expect(old()).toBe(true);
    expect(state.values.get('waves.e2ee.owner')).toBe('profile-a');
    await startE2ee('profile-b');
    expect(old()).toBe(false);
    expect(captureE2eeOwner('profile-b')()).toBe(true);
    expect(state.mailboxSync).toHaveBeenCalledTimes(2);
    stopE2ee();
    expect(getActiveE2eeProfileId()).toBeNull();
  });
});
