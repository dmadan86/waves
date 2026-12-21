// @vitest-environment happy-dom
import { Share, Text } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { activeStrings } from '@/i18n';
import { TodayWeek } from '@/components/calm/TodayWeek';
import { CalmHeader, CalmIconButton } from '@/components/calm/CalmHeader';
import { useRentActions } from '@/components/calm/useRentActions';
import { CalmButton, NeedRow, NeedsYouCard } from '@/components/calm/NeedsYouCard';
import { ComingUpList } from '@/components/calm/ComingUpList';
import { SummaryLine } from '@/components/calm/SummaryLine';
import { UpcomingDatesCard } from '@/components/dates/UpcomingDatesCard';

import { flush, mount } from './covD-mount';

const st = vi.hoisted(() => ({
  push: vi.fn(),
  record: vi.fn(async () => undefined),
  haptic: vi.fn(),
  session: { user: { id: 'u' } } as unknown,
  occurrences: [] as unknown[],
  run: vi.fn(),
  bar: vi.fn(),
}));

vi.mock('@/lib/navigation', () => ({ router: { push: (p: unknown) => st.push(p) } }));
vi.mock('@/data/personalWealth', () => ({
  useWealthWrites: () => ({ recordRent: (...a: unknown[]) => st.record(...(a as [])) }),
}));
vi.mock('@/lib/assistantHaptics', () => ({ hapticSuccess: () => st.haptic() }));
vi.mock('@/components/ScreenHero', () => ({ useHeroStatusBar: (s: string) => st.bar(s) }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ session: st.session, isGuest: false }) }));
vi.mock('@/data/personalDates', () => ({ useDateOccurrences: () => st.occurrences }));
vi.mock('@/lib/dateReminders/useRunDateAction', () => ({ useRunDateAction: () => st.run }));

const t = activeStrings();

beforeEach(() => {
  for (const f of [st.push, st.record, st.haptic, st.run, st.bar]) f.mockClear();
  st.session = { user: { id: 'u' } };
  st.occurrences = [];
});

describe('calm pieces', () => {
  it('TodayWeek: on track, over pace, no budget', async () => {
    const fmt = (n: bigint) => `$${n}`;
    for (const pace of [10_000n, 1n, null]) {
      const m = await mount(
        <TodayWeek
          today="2026-12-17"
          currency="USD"
          spent={{ '2026-12-16': 500n, '2026-12-17': 200n }}
          pace={pace}
          dueDates={new Set(['2026-12-18'])}
          fmt={fmt}
        />,
      );
      expect(m.text()).toContain('$700');
      await m.unmount();
    }
  });

  it('CalmHeader with back and icon button with dot', async () => {
    const onBack = vi.fn();
    const onPress = vi.fn();
    const m = await mount(
      <CalmHeader dateLine="Thu 17 Dec" title="Today" onBack={onBack} topInset={false}>
        <CalmIconButton icon="add" label="Add" onPress={onPress} dot />
      </CalmHeader>,
    );
    expect(m.text()).toContain('Today');
    expect(st.bar).toHaveBeenCalledWith('dark');
    await m.press(t.common.back);
    expect(onBack).toHaveBeenCalled();
    await m.press('Add');
    expect(onPress).toHaveBeenCalled();
    await m.unmount();
    const n = await mount(<CalmHeader dateLine="d" title="T" />);
    expect(n.byLabel(t.common.back)).toBeNull();
    await n.unmount();
  });

  it('useRentActions: records rent and shares a reminder', async () => {
    const share = vi.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as never);
    let api: ReturnType<typeof useRentActions> | null = null;
    function Probe() {
      api = useRentActions('g1', '2026-12-17');
      return <Text>ok</Text>;
    }
    const m = await mount(<Probe />);
    const item = {
      rule: { id: 'r' },
      propertyId: 'p',
      amount: 900n,
      unit: 'Flat 2',
      full: true,
      tenant: 'Sam',
      dueDate: '2026-12-01',
    } as never;
    api!.markReceived(item);
    await flush(1);
    expect(st.record).toHaveBeenCalledWith({ id: 'r' }, 'p', 900n, '2026-12-17', 'Flat 2', true);
    expect(st.haptic).toHaveBeenCalled();
    api!.remind(item, '$9');
    expect(share).toHaveBeenCalledWith({ message: expect.stringContaining('Sam') });
    share.mockRestore();
    await m.unmount();
  });

  it('NeedRow with one inline action and with two below; CalmButton tones', async () => {
    const a = vi.fn();
    const b = vi.fn();
    const m = await mount(
      <>
        <NeedRow
          icon="cash-outline"
          title="One"
          subtitle="sub"
          actions={[{ label: 'Go', onPress: a }]}
        />
        <NeedRow
          icon="cash-outline"
          iconTone="positive"
          title="Two"
          subtitle="late"
          subtitleTone="negative"
          leading={<Text>LD</Text>}
          actions={[
            { label: 'No', onPress: b, icon: 'close' },
            {
              label: 'Yes',
              onPress: b,
              primary: true,
              tone: 'positive',
              accessibilityLabel: 'Yes!',
            },
          ]}
        />
        <CalmButton label="Out" tone="outline" grow onPress={a} />
        <NeedsYouCard title="Needs you · 3 things" more={{ label: 'Show more', onPress: a }}>
          <Text>kid</Text>
        </NeedsYouCard>
        <NeedsYouCard title="Plain">
          <Text>kid2</Text>
        </NeedsYouCard>
      </>,
    );
    await m.press('Go');
    expect(a).toHaveBeenCalled();
    await m.press('Yes!');
    await m.press('No');
    expect(b).toHaveBeenCalledTimes(2);
    expect(m.text()).toContain('LD');
    expect(m.text()).toContain('3 things');
    await m.press('Show more');
    await m.unmount();
  });

  it('ComingUpList and SummaryLine', async () => {
    const onSeeAll = vi.fn();
    const onPress = vi.fn();
    const m = await mount(
      <>
        <ComingUpList
          onSeeAll={onSeeAll}
          rows={[
            { key: 'a', title: 'Rent', subtitle: 's', caption: 'Mon', income: false, onPress },
            { key: 'b', title: 'Pay', subtitle: 's', caption: 'Tue', income: true, onPress },
          ]}
        />
        <SummaryLine text="Spent $5" verdict="on track" ratio={0.5} />
        <SummaryLine text="Spent $9" verdict={null} warn ratio={2} />
      </>,
    );
    await m.press(t.calendar.seeAll);
    expect(onSeeAll).toHaveBeenCalled();
    await m.press(/^Rent/);
    expect(m.text()).toContain('Spent $9');
    await m.unmount();
    const e = await mount(<ComingUpList onSeeAll={onSeeAll} rows={[]} />);
    expect(e.text()).toBe('');
    await e.unmount();
  });
});

describe('UpcomingDatesCard', () => {
  const d = t.dates;
  it('signed out: nothing', async () => {
    st.session = null;
    const m = await mount(<UpcomingDatesCard />);
    expect(m.text()).toBe('');
    await m.unmount();
  });

  it('empty and with dates of each tone; edit and run actions', async () => {
    const e = await mount(<UpcomingDatesCard />);
    expect(e.text()).toContain(d.empty);
    await e.press(d.addDate);
    expect(st.push).toHaveBeenCalledWith('/dates/edit');
    await e.unmount();

    const occ = (key: string, over: Record<string, unknown>) => ({
      key,
      source: 'date',
      kind: 'other',
      id: `id-${key}`,
      name: `Name ${key}`,
      date: '2026-12-20',
      inDays: 3,
      years: null,
      ...over,
    });
    st.occurrences = [
      occ('a', { kind: 'family_birthday' }),
      occ('b', { kind: 'work_anniversary', years: 5 }),
      occ('c', { source: 'festival', kind: 'festival', name: 'Diwali' }),
      occ('d', { kind: 'other' }),
    ];
    const m = await mount(<UpcomingDatesCard />);
    expect(m.text()).toContain('Name a');
    const buttons = Array.from(m.el.querySelectorAll<HTMLElement>('[role="button"]'));
    expect(buttons.length).toBeGreaterThan(3);
    for (const b of buttons) b.click();
    await flush(1);
    expect(
      st.push.mock.calls.some(([p]) => (p as { pathname?: string }).pathname === '/dates/edit'),
    ).toBe(true);
    await m.unmount();
  });
});
