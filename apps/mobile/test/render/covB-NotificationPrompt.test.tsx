// @vitest-environment happy-dom
import { act } from 'react';
import { AppState, Linking } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fill, STRINGS_BY_LANGUAGE } from '@/i18n';
import { NotificationPrompt } from '@/components/NotificationPrompt';
import { mount, tick } from './covB-dom';

const env = vi.hoisted(() => ({
  session: { user: { id: 'me' } } as unknown,
  permission: 'undetermined',
  show: true,
  cta: 'request' as 'request' | 'settings',
  state: { lastShownAt: null as number | null, dismissCount: 0 },
  enableOk: false,
  enableThrows: false,
  join: null as ((name: string | null) => void) | null,
  saves: [] as unknown[],
  resets: 0,
  refreshed: 0,
  enabled: 0,
}));

vi.mock('@/lib/auth', () => ({ useAuth: () => ({ session: env.session }) }));
vi.mock('@/lib/push', () => ({
  pushSupported: true,
  PushPermission: { Granted: 'granted' },
  pushPermissionDetail: async () => ({ permission: env.permission }),
  enablePush: async () => {
    env.enabled += 1;
    if (env.enableThrows) throw new Error('x');
    return { ok: env.enableOk };
  },
  refreshPushToken: async () => {
    env.refreshed += 1;
  },
}));
vi.mock('@/lib/pushPromptPolicy', () => ({
  shouldShowPushPrompt: () => env.show,
  pushCtaAction: () => env.cta,
}));
vi.mock('@/lib/pushPromptStore', () => ({
  loadPushPromptState: async () => env.state,
  onJoinPushPrompt: (fn: (n: string | null) => void) => {
    env.join = fn;
    return () => undefined;
  },
  resetPushPromptState: async () => {
    env.resets += 1;
  },
  savePushPromptState: async (s: unknown) => {
    env.saves.push(s);
  },
}));
vi.mock('@/lib/promptQueue', () => ({ usePromptSlot: () => true }));

const en = STRINGS_BY_LANGUAGE.en;
let appListener: ((s: string) => void) | null = null;

beforeEach(() => {
  env.session = { user: { id: 'me' } };
  env.permission = 'undetermined';
  env.show = true;
  env.cta = 'request';
  env.state = { lastShownAt: null, dismissCount: 0 };
  env.enableOk = false;
  env.enableThrows = false;
  env.join = null;
  env.saves = [];
  env.resets = 0;
  env.refreshed = 0;
  env.enabled = 0;
  vi.spyOn(AppState, 'addEventListener').mockImplementation(((
    _e: string,
    fn: (s: string) => void,
  ) => {
    appListener = fn;
    return { remove: () => undefined };
  }) as never);
});
afterEach(() => vi.restoreAllMocks());

async function joined(name: string | null) {
  await act(async () => env.join?.(name));
  await tick();
}

describe('NotificationPrompt (mounted)', () => {
  it('asks after a join, naming the group; Not now counts a dismissal', async () => {
    const m = await mount(<NotificationPrompt />);
    expect(m.text()).toBe('');
    await joined('Goa');
    expect(m.text()).toContain(fill(en.entry.notifyJoinBody, { group: 'Goa' }));
    expect(env.saves).toHaveLength(1);
    await m.press(en.entry.notifyNotNow);
    expect(env.saves.at(-1)).toMatchObject({ dismissCount: 1 });
    expect(m.text()).not.toContain(en.entry.notifyTitle);
    await m.unmount();
  });

  it('Turn on raises the system dialog; a yes resets the ask, a no counts as dismissed', async () => {
    const m = await mount(<NotificationPrompt />);
    await joined(null);
    expect(m.text()).toContain(en.entry.notifyBody);
    env.enableOk = true;
    await m.press(en.notifications.turnOn);
    expect(env.enabled).toBe(1);
    expect(env.resets).toBe(1);

    await joined(null);
    env.enableOk = false;
    await m.press(en.notifications.turnOn);
    expect(env.saves.at(-1)).toMatchObject({ dismissCount: 1 });

    await joined(null);
    env.enableThrows = true;
    await m.press(en.notifications.turnOn);
    expect(env.enabled).toBe(3);
    await m.unmount();
  });

  it('opens Settings once the system will not ask again', async () => {
    const open = vi.fn(async () => undefined);
    (Linking as unknown as { openSettings: typeof open }).openSettings = open;
    env.cta = 'settings';
    const m = await mount(<NotificationPrompt />);
    await joined('Flat');
    await m.press(en.location.openSettings);
    expect(open).toHaveBeenCalled();
    await m.unmount();
  });

  it('stays down when already granted, or when the policy says wait', async () => {
    env.permission = 'granted';
    env.state = { lastShownAt: 5, dismissCount: 1 };
    const m = await mount(<NotificationPrompt />);
    await joined('Goa');
    expect(m.text()).toBe('');
    expect(env.resets).toBe(1);
    env.permission = 'denied';
    env.show = false;
    await joined('Goa');
    expect(m.text()).toBe('');
    await m.unmount();
  });

  it('coming back with permission newly on registers the phone and closes the card', async () => {
    const m = await mount(<NotificationPrompt />);
    await joined('Goa');
    env.permission = 'granted';
    await act(async () => appListener?.('background'));
    await act(async () => appListener?.('active'));
    await tick();
    expect(env.refreshed).toBe(1);
    expect(m.text()).toBe('');
    await act(async () => appListener?.('active'));
    await tick();
    expect(env.refreshed).toBe(1);
    await m.unmount();
  });

  it('does nothing signed out', async () => {
    env.session = null;
    const m = await mount(<NotificationPrompt />);
    expect(env.join).toBeNull();
    await m.unmount();
  });
});
