import { beforeEach, describe, expect, it, vi } from 'vitest';
import { findAll, findOne, renderHook } from './support/fakeReact';

import { useRemind } from '../src/lib/useRemind';

vi.mock('react', async () => (await import('./support/fakeReact')).reactModule());
vi.mock('react/jsx-runtime', async () => (await import('./support/fakeReact')).jsxModule());
const state = vi.hoisted(() => ({
  storage: new Map<string, string>(),
  setItem: vi.fn(),
  send: vi.fn(),
  show: vi.fn(),
  run: vi.fn(),
}));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => state.storage.get(k) ?? null,
    setItem: (...a: unknown[]) => state.setItem(...a),
  },
}));
vi.mock('react-native', () => ({
  Linking: { openURL: vi.fn(async () => undefined), openSettings: vi.fn() },
  Platform: { OS: 'android' },
  Pressable: 'Pressable',
  Share: { share: vi.fn(async () => ({ action: 'shared' })), dismissedAction: 'dismissed' },
  View: 'View',
}));
vi.mock('@expo/vector-icons/Ionicons', () => ({ default: 'Ionicons' }));
vi.mock('@waves/ui', () => ({
  iconSize: { lg: 20 },
  Sheet: 'Sheet',
  Text: 'Text',
  useTheme: () => ({
    spacing: { sm: 4, md: 8 },
    radius: { md: 8, sm: 4 },
    color: { bg: '#fff', brand: '#00f', brandSoft: '#eef' },
  }),
}));
vi.mock('@/data/api', () => ({
  ensureGroupJoinToken: vi.fn(),
  fetchMyNudgeTimes: vi.fn(),
  groupJoinLink: (v: string) => `https://join/${v}`,
}));
vi.mock('@/demo/ids', () => ({ isDemoGroupId: () => false }));
vi.mock('@/i18n', () => ({
  fill: (s: string) => s,
  useStrings: () => ({
    t: {
      common: { close: 'Close', reminderSent: 'Reminder sent', remindingName: 'Reminding' },
      ghostRemind: { message: 'Hello', messageNoLink: 'Hello without link' },
      people: { remindedToday: 'Already reminded' },
      remindSheet: {
        waves: 'Waves',
        whatsapp: 'WhatsApp',
        sms: 'SMS',
        share: 'Share',
        notOnWaves: 'Not on Waves',
        nudgedToday: 'Nudged today',
        lastUsed: 'Last used',
        title: 'Remind',
        owes: 'Owes',
      },
    },
  }),
}));
vi.mock('@/lib/ghostReminder', () => ({
  channelPlan: () => [],
  ghostReminderMessage: (s: string) => s,
}));
vi.mock('@/lib/nudge', () => ({
  useNudge: () => ({ outcome: null, pending: false, send: (...a: unknown[]) => state.send(...a) }),
}));
vi.mock('@/lib/useUndoableAction', () => ({
  useUndoableAction: () => ({ isPending: () => false, run: (...a: unknown[]) => state.run(...a) }),
}));
vi.mock('@/lib/toast', () => ({
  useToast: () => ({ show: (...a: unknown[]) => state.show(...a) }),
}));
vi.mock('@/lib/settleRow', () => ({
  parseRemindChannel: (v: unknown) => v,
  nudgedWithinWindow: () => false,
  RemindChannel: { Waves: 'waves', WhatsApp: 'whatsapp', Sms: 'sms', Share: 'share' },
  RemindUnavailable: { NotOnWaves: 'not_on_waves', NudgedToday: 'nudged_today' },
  remindOptions: () => [
    { channel: 'waves', enabled: true },
    { channel: 'share', enabled: true },
  ],
}));
vi.mock('@tanstack/react-query', () => ({ useQuery: () => ({ data: null }) }));

describe('reminder sheet and send action', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.storage.clear();
    state.setItem.mockResolvedValue(undefined);
    state.send.mockResolvedValue({ ok: true, label: 'Sent' });
    state.run.mockImplementation(async (fn: () => Promise<void>) => fn());
  });
  it('opens options, remembers the selected Waves channel, and sends through undoable action', async () => {
    const hook = renderHook(() =>
      useRemind({
        groupId: 'g',
        memberId: 'm',
        currency: 'INR',
        joined: true,
        name: 'Ari',
        groupName: 'Flat',
        amountText: '₹80',
      }),
    );
    hook.result.current.open();
    const sheet = findOne(hook.result.current.sheet, (n) => n.type === 'Sheet');
    expect(sheet.props.visible).toBe(true);
    const buttons = findAll(hook.result.current.sheet, (n) => n.type === 'Pressable');
    expect(buttons).toHaveLength(2);
    (buttons[0]!.props.onPress as () => void)();
    (sheet.props.onClosed as () => void)();
    for (let i = 0; i < 4; i++) await Promise.resolve();
    expect(state.setItem).toHaveBeenCalledWith('waves.remind_channel.m', 'waves');
    expect(state.run).toHaveBeenCalled();
    expect(state.send).toHaveBeenCalled();
    expect(state.show).toHaveBeenCalledWith('Reminder sent', 'positive');
    hook.unmount();
  });
});
