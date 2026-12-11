/**
 * The OTA update runtime: background check + download, the native "pending"
 * state, the throttle, and the restart that remembers where the person was.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  checkForOtaUpdate,
  dismissOtaBanner,
  getOtaUpdateState,
  markOtaPending,
  otaUpdatesSupported,
  resetOtaUpdateForTest,
  restartIntoUpdate,
  takeOtaResume,
  watchOtaState,
} from '../src/lib/otaUpdate';
import { OTA_FOREGROUND_THROTTLE_MS } from '../src/lib/otaUpdatePolicy';

const h = vi.hoisted(() => ({
  store: new Map<string, string>(),
  updates: null as null | Record<string, unknown>,
  restartApp: vi.fn<() => Promise<boolean>>(),
}));

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => h.store.get(k) ?? null,
    setItem: async (k: string, v: string) => void h.store.set(k, v),
    removeItem: async (k: string) => void h.store.delete(k),
  },
}));

vi.mock('../src/lib/restart', () => ({
  loadUpdates: () => h.updates,
  restartApp: h.restartApp,
}));

const NOW = 1_800_000_000_000;

function fakeUpdates(over: Record<string, unknown> = {}) {
  return {
    isEnabled: true,
    reloadAsync: vi.fn(),
    checkForUpdateAsync: vi.fn(async () => ({ isAvailable: true })),
    fetchUpdateAsync: vi.fn(async () => ({ isNew: true })),
    latestContext: { isUpdatePending: false, isChecking: false, isDownloading: false },
    addUpdatesStateChangeListener: vi.fn(() => ({ remove: vi.fn() })),
    ...over,
  };
}

beforeEach(() => {
  resetOtaUpdateForTest();
  h.store.clear();
  h.updates = fakeUpdates();
  h.restartApp.mockReset();
  vi.stubGlobal('__DEV__', false);
});

describe('checkForOtaUpdate', () => {
  it('downloads an available update and marks it pending', async () => {
    await checkForOtaUpdate('launch', NOW);
    const u = h.updates as ReturnType<typeof fakeUpdates>;
    expect(u.checkForUpdateAsync).toHaveBeenCalledTimes(1);
    expect(u.fetchUpdateAsync).toHaveBeenCalledTimes(1);
    // A second check is pointless once one is waiting.
    await checkForOtaUpdate('foreground', NOW + OTA_FOREGROUND_THROTTLE_MS);
    expect(u.checkForUpdateAsync).toHaveBeenCalledTimes(1);
  });

  it('throttles foreground checks', async () => {
    h.updates = fakeUpdates({ checkForUpdateAsync: vi.fn(async () => ({ isAvailable: false })) });
    const u = h.updates as ReturnType<typeof fakeUpdates>;
    await checkForOtaUpdate('launch', NOW);
    await checkForOtaUpdate('foreground', NOW + 60_000);
    expect(u.checkForUpdateAsync).toHaveBeenCalledTimes(1);
    await checkForOtaUpdate('foreground', NOW + OTA_FOREGROUND_THROTTLE_MS);
    expect(u.checkForUpdateAsync).toHaveBeenCalledTimes(2);
  });

  it('leaves the native launch check alone while it runs', async () => {
    h.updates = fakeUpdates({
      latestContext: { isUpdatePending: false, isChecking: true, isDownloading: false },
    });
    await checkForOtaUpdate('launch', NOW);
    expect(
      (h.updates as ReturnType<typeof fakeUpdates>).checkForUpdateAsync,
    ).not.toHaveBeenCalled();
  });

  it('never rejects when the server fails', async () => {
    h.updates = fakeUpdates({
      checkForUpdateAsync: vi.fn(async () => {
        throw new Error('offline');
      }),
    });
    await expect(checkForOtaUpdate('launch', NOW)).resolves.toBeUndefined();
  });

  it('does nothing without expo-updates, when disabled, or in development', async () => {
    h.updates = null;
    expect(otaUpdatesSupported()).toBe(false);
    await expect(checkForOtaUpdate('launch', NOW)).resolves.toBeUndefined();

    h.updates = fakeUpdates({ isEnabled: false });
    expect(otaUpdatesSupported()).toBe(false);
    await checkForOtaUpdate('launch', NOW);
    expect(
      (h.updates as ReturnType<typeof fakeUpdates>).checkForUpdateAsync,
    ).not.toHaveBeenCalled();

    h.updates = fakeUpdates();
    vi.stubGlobal('__DEV__', true);
    expect(otaUpdatesSupported()).toBe(false);
  });
});

describe('watchOtaState', () => {
  it('picks up an update the native launch check downloaded', async () => {
    let listener: ((e: { context: { isUpdatePending: boolean } }) => void) | null = null;
    h.updates = fakeUpdates({
      addUpdatesStateChangeListener: vi.fn((fn) => {
        listener = fn;
        return { remove: vi.fn() };
      }),
    });
    watchOtaState();
    watchOtaState(); // once per process
    const u = h.updates as ReturnType<typeof fakeUpdates>;
    expect(u.addUpdatesStateChangeListener).toHaveBeenCalledTimes(1);
    listener!({ context: { isUpdatePending: true } });
    // Pending now: a check would only repeat it.
    await checkForOtaUpdate('launch', NOW);
    expect(u.checkForUpdateAsync).not.toHaveBeenCalled();
  });

  it('reads an update already pending at launch', async () => {
    h.updates = fakeUpdates({
      latestContext: { isUpdatePending: true, isChecking: false, isDownloading: false },
    });
    watchOtaState();
    await checkForOtaUpdate('launch', NOW);
    expect(
      (h.updates as ReturnType<typeof fakeUpdates>).checkForUpdateAsync,
    ).not.toHaveBeenCalled();
  });
});

describe('restartIntoUpdate / takeOtaResume', () => {
  it('saves a calm screen, restarts, and reopens it once', async () => {
    h.restartApp.mockResolvedValue(true);
    await expect(restartIntoUpdate('/group/abc', { view: 'month', resume: '1' })).resolves.toBe(
      true,
    );
    expect(h.restartApp).toHaveBeenCalledTimes(1);
    expect(JSON.parse(h.store.get('waves.otaResume')!)).toMatchObject({
      pathname: '/group/abc',
      params: { view: 'month' },
    });

    // The reloaded process.
    resetOtaUpdateForTest();
    await expect(takeOtaResume()).resolves.toBe('/group/abc?view=month');
    expect(h.store.has('waves.otaResume')).toBe(false);
    // Single-use, even within the process.
    await expect(takeOtaResume()).resolves.toBe('/group/abc?view=month');
    resetOtaUpdateForTest();
    await expect(takeOtaResume()).resolves.toBeNull();
  });

  it('saves nothing for a busy screen and clears an older note', async () => {
    h.restartApp.mockResolvedValue(true);
    h.store.set('waves.otaResume', JSON.stringify({ pathname: '/me', params: {}, savedAt: 1 }));
    await restartIntoUpdate('/voice', { heard: 'tea 40' });
    expect(h.store.has('waves.otaResume')).toBe(false);
  });

  it('drops the note when the restart is refused', async () => {
    h.restartApp.mockResolvedValue(false);
    await expect(restartIntoUpdate('/me', {})).resolves.toBe(false);
    expect(h.store.has('waves.otaResume')).toBe(false);
  });

  it('ignores a stale or damaged note', async () => {
    h.store.set('waves.otaResume', JSON.stringify({ pathname: '/me', params: {}, savedAt: 1 }));
    await expect(takeOtaResume()).resolves.toBeNull();
    resetOtaUpdateForTest();
    h.store.set('waves.otaResume', '{not json');
    await expect(takeOtaResume()).resolves.toBeNull();
  });
});

describe('markOtaPending', () => {
  it('stops further checks once the settings screen downloaded one', async () => {
    markOtaPending();
    await checkForOtaUpdate('launch', NOW);
    expect(
      (h.updates as ReturnType<typeof fakeUpdates>).checkForUpdateAsync,
    ).not.toHaveBeenCalled();
    expect(getOtaUpdateState()).toEqual({ pending: true, dismissed: false });
  });

  it('Not now hides it for the session only', () => {
    markOtaPending();
    dismissOtaBanner();
    expect(getOtaUpdateState()).toEqual({ pending: true, dismissed: true });
    resetOtaUpdateForTest();
    expect(getOtaUpdateState().dismissed).toBe(false);
  });
});
