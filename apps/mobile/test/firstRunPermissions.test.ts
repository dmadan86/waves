import { describe, expect, it, vi } from 'vitest';

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: vi.fn(), setItem: vi.fn() },
}));
vi.mock('react-native', () => ({ Platform: { OS: 'android' }, Linking: {} }));
vi.mock('@/lib/micPermission', () => ({ ensureMicPermission: vi.fn() }));
vi.mock('@/lib/push', () => ({
  enablePush: vi.fn(),
  pushPermissionDetail: vi.fn(),
  PushPermission: { Granted: 'granted', Denied: 'denied', Undetermined: 'undetermined' },
}));

const { permissionsToAsk } = await import('../src/lib/firstRunPermissions');

const N = (permission: string, canAskAgain = true) => ({
  permission: permission as never,
  canAskAgain,
});

describe('permissionsToAsk', () => {
  it('asks for both when nothing is decided', () => {
    expect(permissionsToAsk(N('undetermined'), { granted: false, canAskAgain: true })).toEqual({
      notifications: true,
      mic: true,
    });
  });
  it('skips what is granted', () => {
    expect(permissionsToAsk(N('granted'), { granted: true, canAskAgain: true })).toEqual({
      notifications: false,
      mic: false,
    });
  });
  it('skips what the system will not ask again (blocked, simulator)', () => {
    expect(permissionsToAsk(N('denied', false), { granted: false, canAskAgain: false })).toEqual({
      notifications: false,
      mic: false,
    });
  });
  it('asks only the undecided one', () => {
    expect(permissionsToAsk(N('granted'), { granted: false, canAskAgain: true })).toEqual({
      notifications: false,
      mic: true,
    });
  });
});
