// @vitest-environment happy-dom
import { useEffect } from 'react';
import { Text, View } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { activeStrings } from '@/i18n';
import { PromptTrailing, usePromptRow, type PromptRow } from '@/components/home/HomePromptRows';

import AsyncStorage from '@react-native-async-storage/async-storage';

import { flush, mount } from './covD-mount';

const st = vi.hoisted(() => ({
  push: vi.fn(),
  restore: { wants: false, dismiss: vi.fn() },
  backup: { wants: false, answer: vi.fn() },
  permission: {
    pick: null as null | { kind: string; escalated: boolean },
    askable: true,
    onAction: vi.fn(),
    onDismiss: vi.fn(),
    onShown: vi.fn(),
  },
  tip: null as null | { icon: string; title: string; body: string; route?: string },
  retire: vi.fn(),
  guest: false,
  createdAt: '2020-01-01T00:00:00Z' as string | undefined,
  timeline: 0,
}));

vi.mock('@/lib/navigation', () => ({ router: { push: (p: unknown) => st.push(p) } }));
vi.mock('@/components/RestorePrompt', () => ({ useRestoreOffer: () => st.restore }));
vi.mock('@/components/BackupReminder', () => ({ useBackupReminder: () => st.backup }));
vi.mock('@/components/home/usePermissionReminder', () => ({
  usePermissionReminder: () => st.permission,
}));
vi.mock('@/lib/tips', () => ({
  useDashboardTips: () => ({ tip: st.tip, dismiss: st.retire }),
}));
vi.mock('@/data/hooks', () => ({
  useMyTimeline: () => ({ data: Array.from({ length: st.timeline }, (_, i) => ({ id: i })) }),
}));
vi.mock('@/lib/auth', () => ({
  useAuth: () => ({
    session: { user: { id: 'u1', created_at: st.createdAt } },
    isGuest: st.guest,
  }),
}));

const t = activeStrings();
const box: { last: PromptRow | null } = { last: null };

function Probe({ txns = [] }: { txns?: never[] }) {
  const row = usePromptRow(txns);
  useEffect(() => {
    box.last = row;
  });
  return (
    <View>
      <Text>{row ? `${row.key}|${row.title}|${row.subtitle ?? ''}|${row.action}` : 'none'}</Text>
      {row ? <PromptTrailing row={row} /> : null}
    </View>
  );
}

beforeEach(async () => {
  await AsyncStorage.removeItem('waves.homePrompt.tip.u1');
  await AsyncStorage.removeItem('waves.homePrompt.guest.u1');
  st.push.mockClear();
  st.restore = { wants: false, dismiss: vi.fn() };
  st.backup = { wants: false, answer: vi.fn() };
  st.permission = {
    pick: null,
    askable: true,
    onAction: vi.fn(),
    onDismiss: vi.fn(),
    onShown: vi.fn(),
  };
  st.tip = null;
  st.retire.mockClear();
  st.guest = false;
  st.timeline = 0;
  box.last = null;
});

describe('usePromptRow', () => {
  it('nothing wanted: no row', async () => {
    const m = await mount(<Probe />);
    expect(m.text()).toBe('none');
    await m.unmount();
  });

  it('restore comes first and its action opens backup', async () => {
    st.restore.wants = true;
    st.backup.wants = true;
    const m = await mount(<Probe />);
    expect(m.text()).toContain(`restore|${t.backup.restorePromptTitle}`);
    await m.press(new RegExp(`^${t.backup.restoreNow}, `));
    expect(st.restore.dismiss).toHaveBeenCalled();
    expect(st.push).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/settings/backup' }));
    await m.press(t.common.close);
    expect(st.restore.dismiss).toHaveBeenCalledTimes(2);
    await m.unmount();
  });

  it('backup row', async () => {
    st.backup.wants = true;
    const m = await mount(<Probe />);
    expect(m.text()).toContain(`backup|${t.backup.reminderTitle}`);
    box.last?.onAction();
    expect(st.backup.answer).toHaveBeenCalled();
    expect(st.push).toHaveBeenCalledWith('/settings/backup');
    await m.unmount();
  });

  it('permission row: shown once, escalated copy, settings when not askable', async () => {
    st.permission.pick = { kind: 'mic', escalated: true };
    st.permission.askable = false;
    const m = await mount(<Probe />);
    const copy = t.permissionReminder.mic;
    expect(m.text()).toContain(
      `permission|${copy.title}|${copy.missing}|${t.permissionReminder.openSettings}`,
    );
    expect(st.permission.onShown).toHaveBeenCalled();
    await m.unmount();

    st.permission.pick = { kind: 'location', escalated: false };
    st.permission.askable = true;
    const n = await mount(<Probe />);
    expect(n.text()).toContain(t.permissionReminder.location.body);
    expect(n.text()).toContain(t.permissionReminder.turnOn);
    await n.unmount();
  });

  it('guest row: sign up, close hides it for the day', async () => {
    st.guest = true;
    st.timeline = 20;
    const m = await mount(<Probe />);
    expect(m.text()).toContain(`guest|${t.tabs.addYourDetails}`);
    box.last?.onAction();
    expect(st.push).toHaveBeenCalledWith('/settings/account');
    await m.press(t.common.close);
    await flush(2);
    expect(m.text()).toBe('none');
    await m.unmount();
  });

  it('tip row: routed tip opens, unrouted retires', async () => {
    st.tip = { icon: 'bulb-outline', title: 'Tip A', body: 'Body A', route: '/x' };
    const m = await mount(<Probe />);
    expect(m.text()).toContain(`tip|Tip A|Body A|${t.tips.action}`);
    await m.press(new RegExp(`^${t.tips.action}, `));
    expect(st.push).toHaveBeenCalledWith('/x');
    await m.unmount();
    await AsyncStorage.removeItem('waves.homePrompt.tip.u1');

    st.tip = { icon: 'bulb-outline', title: 'Tip B', body: 'Body B' };
    const n = await mount(<Probe />);
    expect(n.text()).toContain(t.misc.gotIt);
    box.last?.onAction();
    expect(st.retire).toHaveBeenCalled();
    await flush(1);
    await n.unmount();
    st.tip = { icon: 'bulb-outline', title: 'Tip C', body: 'Body C' };
    const o = await mount(<Probe />);
    // stamped today for this account: hidden
    expect(o.text()).toBe('none');
    await o.unmount();
  });
});
