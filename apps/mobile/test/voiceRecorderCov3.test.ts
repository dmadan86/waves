import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  deviceInfo,
  EMPTY_PROFILE,
  loadProfile,
  saveProfile,
  speakerOf,
} from '../src/lib/voiceRecorder';

const storage = vi.hoisted(() => ({ getItem: vi.fn(), setItem: vi.fn() }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: storage }));
vi.mock('expo-device', () => ({ modelName: 'Pixel', deviceName: 'Android', osVersion: '15' }));
vi.mock('expo-file-system', () => ({}));
vi.mock('expo-sharing', () => ({}));
vi.mock('react-native', () => ({ Platform: { OS: 'android', Version: 35 } }));
vi.mock('@/lib/device', () => ({ appVersion: () => '1.2.3' }));
vi.mock('@/lib/micPermission', () => ({ ensureMicPermission: vi.fn() }));

describe('voice recorder profile helpers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storage.getItem.mockResolvedValue(null);
    storage.setItem.mockResolvedValue(undefined);
  });

  it('uses defaults for missing or malformed saved profile', async () => {
    expect(await loadProfile()).toEqual(EMPTY_PROFILE);
    storage.getItem.mockResolvedValueOnce('{broken');
    expect(await loadProfile()).toEqual(EMPTY_PROFILE);
  });

  it('fills old partial profiles and persists complete profiles', async () => {
    storage.getItem.mockResolvedValueOnce('{"label":"Tester","consented":true}');
    expect(await loadProfile()).toEqual({ ...EMPTY_PROFILE, label: 'Tester', consented: true });
    const profile = { ...EMPTY_PROFILE, label: 'Tester' };
    await saveProfile(profile);
    expect(storage.setItem).toHaveBeenCalledWith(
      'waves.voiceRecorder.profile.v1',
      JSON.stringify(profile),
    );
    expect(speakerOf(profile).label).toBe('Tester');
  });

  it('uses device fallbacks and keeps requested locale', () => {
    expect(deviceInfo('en-IN')).toEqual({
      model: 'Pixel',
      os: 'android',
      osVersion: '15',
      appVersion: '1.2.3',
      locale: 'en-IN',
    });
  });
});
