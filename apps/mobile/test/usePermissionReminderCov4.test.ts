import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from './support/fakeReact';

import { usePermissionReminder } from '../src/components/home/usePermissionReminder';

vi.mock('react', async () => (await import('./support/fakeReact')).reactModule());
const state = vi.hoisted(() => ({
  stamp: null as string | null,
  saves: vi.fn(),
  enablePush: vi.fn(),
  location: vi.fn(),
  settings: vi.fn(async () => undefined),
}));
vi.mock('expo-device', () => ({ isDevice: true }));
vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
  AppState: { addEventListener: vi.fn(() => ({ remove: vi.fn() })) },
  Linking: {
    openSettings: (...a: unknown[]) => (state.settings as (...x: unknown[]) => unknown)(...a),
  },
}));
vi.mock('@/lib/homePrompts', () => ({
  loadPromptStamp: async () => state.stamp,
  savePromptStamp: (...a: unknown[]) => state.saves(...a),
}));
vi.mock('@/lib/location', () => ({
  locationPermissionDetail: async () => ({ granted: false, canAskAgain: true }),
  requestLocationPermission: (...a: unknown[]) => state.location(...a),
}));
vi.mock('@/lib/micPermission', () => ({ ensureMicPermission: vi.fn() }));
vi.mock('@/lib/permissionReminders', () => ({
  forgetGranted: (s: object) => s,
  markActed: (s: object) => ({ ...s, acted: true }),
  markClosed: (s: object) => ({ ...s, closed: true }),
  markShown: (s: object) => ({ ...s, shown: true }),
  parseReminderState: (s: string | null) => (s ? JSON.parse(s) : {}),
  pickReminder: (off: string[]) => (off.length ? { kind: 'notifications' } : null),
  reminderMatters: () => true,
  REMINDER_KINDS: ['notifications', 'location', 'mic'],
  seededRandom: () => () => 0.5,
}));
vi.mock('@/lib/permissionUse', () => ({ hasPermissionUse: async () => false }));
vi.mock('@/lib/phonePrompt', () => ({ localDay: () => '2026-12-17' }));
vi.mock('@/lib/push', () => ({
  enablePush: (...a: unknown[]) => state.enablePush(...a),
  PushPermission: { Granted: 'granted' },
  pushPermissionDetail: async () => ({ permission: 'denied', canAskAgain: true }),
  pushSupported: true,
}));

describe('permission reminder load and actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.stamp = null;
  });
  it('loads a permission state, marks it shown and asks through the matching platform action', async () => {
    const hook = renderHook(() => usePermissionReminder('owner-1'));
    expect(hook.result.current.pick).toBeNull();
    for (let i = 0; i < 8; i++) await Promise.resolve();
    expect(hook.result.current).toMatchObject({ pick: { kind: 'notifications' }, askable: true });
    hook.result.current.onShown();
    expect(state.saves).toHaveBeenCalledWith(
      'permissions',
      'owner-1',
      expect.stringContaining('shown'),
    );
    hook.result.current.onAction();
    await Promise.resolve();
    expect(state.enablePush).toHaveBeenCalledWith(true);
    hook.result.current.onDismiss();
    expect(state.saves).toHaveBeenLastCalledWith(
      'permissions',
      'owner-1',
      expect.stringContaining('closed'),
    );
    hook.unmount();
  });
});
