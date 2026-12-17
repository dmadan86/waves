import { beforeEach, describe, expect, it, vi } from 'vitest';

import { readGroupGate } from '../src/lib/adGates';

const storage = vi.hoisted(() => ({ getItem: vi.fn(), setItem: vi.fn() }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: storage }));
vi.mock('expo-network', () => ({}));
vi.mock('expo-localization', () => ({ getLocales: () => [{ regionCode: 'IN' }] }));
vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
  AppState: { currentState: 'active', addEventListener: vi.fn() },
}));
vi.mock('@/sync/engine', () => ({
  syncEngine: { getState: () => ({ queue: [] }) },
  SyncStatus: {},
}));
vi.mock('@/lib/backend', () => ({ backend: { rpc: vi.fn() } }));
vi.mock('@/lib/adsSdk', () => ({ defaultRewardedAdDeps: vi.fn() }));
vi.mock('@/lib/adEvents', () => ({
  adClocks: vi.fn(),
  flushAdEvents: vi.fn(),
  logAdEvent: vi.fn(),
}));
vi.mock('@/lib/adGateRunner', () => ({ runGateAd: vi.fn(), prepareInterstitial: vi.fn() }));

describe('readGroupGate', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns valid cached server config', async () => {
    storage.getItem.mockResolvedValueOnce('{"groupGate":false,"freeGroups":4}');
    await expect(readGroupGate()).resolves.toEqual({ groupGate: false, freeGroups: 4 });
  });

  it.each([
    null,
    'not-json',
    '{"groupGate":"yes","freeGroups":3}',
    '{"groupGate":true,"freeGroups":2.5}',
  ])('falls back to defaults for invalid cache %s', async (raw) => {
    storage.getItem.mockResolvedValueOnce(raw);
    await expect(readGroupGate()).resolves.toEqual({ groupGate: true, freeGroups: 2 });
  });
});
