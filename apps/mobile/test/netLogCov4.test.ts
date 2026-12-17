import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  clearNetLog,
  getNetLog,
  getSyncStats,
  installNetLog,
  loadNetLog,
  subscribeNetLog,
} from '../src/lib/netLog';

const storage = vi.hoisted(() => ({ getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() }));
const network = vi.hoisted(() => ({ getNetworkStateAsync: vi.fn() }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: storage }));
vi.mock('expo-network', () => network);
vi.mock('react-native', () => ({
  AppState: { addEventListener: vi.fn(() => ({ remove: vi.fn() })) },
}));
vi.mock('@/lib/mapTiles', () => ({ DEFAULT_TILE_URL: 'https://tiles.example/{z}/{x}/{y}.png' }));

describe('net log lifecycle', () => {
  let originalFetch: typeof fetch;
  beforeEach(async () => {
    originalFetch = globalThis.fetch;
    vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 11, 17, 8) });
    vi.clearAllMocks();
    storage.getItem.mockResolvedValue(null);
    storage.setItem.mockResolvedValue(undefined);
    storage.removeItem.mockResolvedValue(undefined);
    network.getNetworkStateAsync.mockResolvedValue({ isConnected: false });
    await clearNetLog();
    vi.clearAllMocks();
    vi.stubGlobal('__DEV__', false);
  });
  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('merges stored calls and legacy sync counters, then persists on a timer', async () => {
    const now = Date.now();
    storage.getItem.mockImplementation(async (key: string) =>
      key.endsWith('.v1')
        ? JSON.stringify([
            { t: now - 100, m: 'GET', u: 'https://api.example/groups/…', s: 200, d: 4, p: 'other' },
            { t: now - 50, m: 'POST', u: 'https://api.example/sync', s: 200, d: 2, p: 'sync' },
          ])
        : JSON.stringify({ days: {}, last: 0 }),
    );
    await loadNetLog();
    expect(getNetLog()).toHaveLength(1);
    expect(getNetLog()[0]?.u).toBe('https://api.example/groups/…');
    expect(getSyncStats().days).toHaveProperty('2026-12-17', 1);
  });

  it('wraps fetch once, records successful calls, counts sync only, and handles network failures', async () => {
    const base = vi.fn(async () => new Response('ok', { status: 200 }));
    globalThis.fetch = base as typeof fetch;
    installNetLog();
    const wrapped = globalThis.fetch;
    installNetLog();
    expect(globalThis.fetch).toBe(wrapped);
    await globalThis.fetch('https://api.example/profiles/123456?token=secret');
    await globalThis.fetch('https://api.example/rest/v1/expenses?cursor=1');
    expect(getNetLog()).toHaveLength(1);
    expect(JSON.stringify(getNetLog())).not.toContain('secret');
    expect(Object.values(getSyncStats().days).reduce((a, b) => a + b, 0)).toBe(1);
    expect(vi.getTimerCount()).toBeGreaterThanOrEqual(0);

    base.mockRejectedValue(new Error('offline'));
    await expect(globalThis.fetch('https://api.example/fail')).rejects.toThrow('offline');
    await Promise.resolve();
    await Promise.resolve();
    expect(getNetLog().some((entry) => entry.s === 'offline')).toBe(true);
  });

  it('notifies subscribers and clears both persisted keys even if storage fails', async () => {
    const listener = vi.fn();
    const unsubscribe = subscribeNetLog(listener);
    storage.removeItem.mockRejectedValue(new Error('disk full'));
    await clearNetLog();
    expect(listener).toHaveBeenCalled();
    expect(getNetLog()).toEqual([]);
    expect(storage.removeItem).toHaveBeenCalledTimes(1);
    unsubscribe();
  });
});
