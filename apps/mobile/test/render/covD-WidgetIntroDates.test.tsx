// @vitest-environment happy-dom
import { Pressable, Text } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { activeStrings } from '@/i18n';
import { WidgetIntroHost } from '@/components/widgetIntro/WidgetIntroHost';
import { DateReminderCard } from '@/components/dates/DateReminderCard';

import { flush, mount } from './covD-mount';

const st = vi.hoisted(() => ({
  session: { user: { id: 'u' } } as unknown,
  guest: false,
  granted: true,
  eligible: true,
  saved: [] as unknown[],
  done: vi.fn(),
  updates: (() => ({ updateId: 'u1' })) as () => unknown,
  // dates
  card: null as unknown,
  plan: null as unknown,
  sync: vi.fn(async () => undefined),
  dismiss: vi.fn(),
  run: vi.fn(),
  owner: 'u',
  action: 'call' as string | null,
}));

vi.mock('expo-router', async () => {
  const { useEffect } = await import('react');
  return {
    useFocusEffect: (cb: () => void | (() => void)) => useEffect(cb, [cb]),
    useRouter: () => ({}),
  };
});
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ session: st.session, isGuest: st.guest }) }));
vi.mock('@/lib/device', () => ({ appVersion: () => '1.2.3' }));
vi.mock('@/lib/restart', () => ({ loadUpdates: () => st.updates() }));
vi.mock('@/lib/promptQueue', () => ({
  usePromptSlot: (o: { active: boolean }) => o.active && st.granted,
}));
vi.mock('@/lib/widgetIntro', () => ({
  afterNever: (s: object) => ({ ...s, never: true }),
  afterNotNow: (s: object) => ({ ...s, notNow: true }),
  afterShown: (s: object) => ({ ...s, shown: true }),
  loadIntroState: async () => ({ n: 1 }),
  loadTypedExpenses: async () => 5,
  loadWidgetSeen: async () => false,
  markIntroDone: () => st.done(),
  recordLaunch: async () => ({ openDays: 3, fresh: true }),
  saveIntroState: async (s: unknown) => {
    st.saved.push(s);
  },
  widgetIntroEligible: () => st.eligible,
}));
vi.mock('@/components/widgetIntro/WidgetIntroSheet', () => ({
  default: (p: {
    visible: boolean;
    onAdd: () => void;
    onDone: () => void;
    onNotNow: () => void;
    onNever: () => void;
    onClosed: () => void;
  }) => (
    <>
      <Text>{p.visible ? 'intro-open' : 'intro-closing'}</Text>
      {(['onAdd', 'onDone', 'onNotNow', 'onNever', 'onClosed'] as const).map((k) => (
        <Pressable key={k} accessibilityRole="button" accessibilityLabel={k} onPress={p[k]}>
          <Text>{k}</Text>
        </Pressable>
      ))}
    </>
  ),
}));

vi.mock('@/data/personalDates', () => ({ useReminderOccurrences: () => [{ key: 'o1' }] }));
vi.mock('@/lib/dateReminders/store', () => ({
  dismissOccurrence: (k: string) => st.dismiss(k),
  useDatePrefs: () => ({ dismissed: [], owner: st.owner }),
}));
vi.mock('@/lib/dateReminders/plan', () => ({
  leadDays: () => 2,
  pickReminderCard: () => st.card,
  planDateNotification: () => st.plan,
}));
vi.mock('@/lib/dateReminders/notify', () => ({
  syncDateNotification: (...a: unknown[]) => st.sync(...(a as [])),
}));
vi.mock('@/lib/dateReminders/actions', () => ({ actionFor: () => st.action }));
vi.mock('@/lib/dateReminders/text', () => ({
  actionLabel: (a: string) => `Do ${a}`,
  askOf: () => 'Shall we?',
  headlineOf: () => "Mum's birthday is soon.",
}));
vi.mock('@/lib/dateReminders/useRunDateAction', () => ({ useRunDateAction: () => st.run }));
vi.mock('@/lib/observability', () => ({ reportHandled: () => undefined }));

beforeEach(() => {
  st.session = { user: { id: 'u' } };
  st.guest = false;
  st.granted = true;
  st.eligible = true;
  st.saved = [];
  st.done.mockClear();
  st.card = null;
  st.plan = null;
  st.sync.mockClear();
  st.dismiss.mockClear();
  st.run.mockClear();
  st.owner = 'u';
  st.action = 'call';
});

describe('WidgetIntroHost', () => {
  it('shows once eligible, counts the showing, and closes through each answer', async () => {
    const m = await mount(<WidgetIntroHost />);
    await flush(3);
    expect(m.text()).toContain('intro-open');
    expect(st.saved).toContainEqual({ n: 1, shown: true });
    await m.press('onAdd');
    expect(st.done).toHaveBeenCalled();
    await m.press('onNotNow');
    await flush(2);
    expect(st.saved.some((s) => (s as { notNow?: boolean }).notNow)).toBe(true);
    expect(m.text()).toContain('intro-closing');
    await m.press('onClosed');
    expect(m.text()).toBe('');
    await m.unmount();
  });

  it('never and done close too; an update lookup that throws counts as embedded', async () => {
    st.updates = () => {
      throw new Error('no updates');
    };
    const m = await mount(<WidgetIntroHost />);
    await flush(3);
    await m.press('onNever');
    await flush(2);
    expect(st.saved.some((s) => (s as { never?: boolean }).never)).toBe(true);
    await m.unmount();
    const n = await mount(<WidgetIntroHost />);
    await flush(3);
    await n.press('onDone');
    expect(n.text()).toContain('intro-closing');
    await n.unmount();
  });

  it('not eligible: nothing', async () => {
    st.eligible = false;
    const m = await mount(<WidgetIntroHost />);
    await flush(3);
    expect(m.text()).toBe('');
    await m.unmount();
  });
});

describe('DateReminderCard', () => {
  const d = activeStrings().dates;

  it('signed out: nothing, no notification pass', async () => {
    st.session = null;
    const m = await mount(<DateReminderCard />);
    expect(m.text()).toBe('');
    expect(st.sync).not.toHaveBeenCalled();
    await m.unmount();
  });

  it('no card: clears the notification', async () => {
    const m = await mount(<DateReminderCard />);
    expect(st.sync).toHaveBeenCalledWith(null);
    expect(m.text()).toBe('');
    await m.unmount();
  });

  it('a card: the action runs it, not this time only dismisses; plans the notification', async () => {
    st.card = { key: 'o1' };
    st.plan = { fireAt: 123, item: { key: 'o1', inDays: 5 } };
    st.sync.mockRejectedValueOnce(new Error('denied'));
    const m = await mount(<DateReminderCard />);
    expect(m.text()).toContain("Mum's birthday is soon. Shall we?");
    expect(m.text()).toContain(d.reminder.from);
    expect(st.sync).toHaveBeenCalledWith({
      fireAt: 123,
      itemKey: 'o1',
      title: d.notifTitle,
      body: "Mum's birthday is soon. Shall we?",
    });
    await m.press('Do call');
    expect(st.dismiss).toHaveBeenCalledWith('o1');
    expect(st.run).toHaveBeenCalledWith({ key: 'o1' });
    st.run.mockClear();
    await m.press(d.reminder.notThisTime);
    expect(st.run).not.toHaveBeenCalled();
    expect(st.dismiss).toHaveBeenCalledTimes(2);
    await m.unmount();
  });

  it('a card with no action shows only the dismiss chip', async () => {
    st.card = { key: 'o2' };
    st.action = null;
    const m = await mount(<DateReminderCard />);
    expect(m.byLabel(/^Do /)).toBeNull();
    expect(m.byLabel(d.reminder.notThisTime)).not.toBeNull();
    await m.unmount();
  });
});
