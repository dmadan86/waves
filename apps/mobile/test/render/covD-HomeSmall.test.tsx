// @vitest-environment happy-dom
import { Text } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { activeStrings } from '@/i18n';
import { HomeQuickActions } from '@/components/home/HomeQuickActions';
import { CollectPayTiles } from '@/components/home/CollectPayTiles';
import { SnapshotNeeds } from '@/components/home/HomeSnapshotView';
import { HomeSpendingCard } from '@/components/home/HomeSpendingCard';
import { HomeBalanceCard as PlainBalanceCard } from '@/components/home/HomeBalanceCard';
import { HomeBalanceCard as ScenicBalanceCard } from '@/components/home/ScenicBalanceCard';
import { HomeHeroBackground, scrimColorsFor } from '@/components/home/HomeHeroBackground';
import { PersonalHeroBackground } from '@/components/home/PersonalHeroBackground';
import { GlassSurface } from '@/components/home/GlassSurface';
import { Scene } from '@/lib/scene';

import { mount } from './covD-mount';

const st = vi.hoisted(() => ({
  push: vi.fn(),
  credits: null as null | Record<string, unknown>,
  anchor: vi.fn(),
}));

vi.mock('@/lib/navigation', () => ({ router: { push: (p: unknown) => st.push(p) } }));
vi.mock('@/lib/useHeroCreditsAction', () => ({
  useHeroCreditsAction: () => ({ action: st.credits, sheet: null }),
}));
vi.mock('@/lib/measureAnchor', () => ({
  measureAnchor: (_r: unknown, cb: (a: unknown) => void) => {
    st.anchor();
    cb(null);
  },
}));
vi.mock('@/lib/tour', () => ({
  TourTarget: ({ children }: { children: React.ReactNode }) => children,
}));

const t = activeStrings();

beforeEach(() => {
  st.push.mockClear();
  st.anchor.mockClear();
  st.credits = null;
});

describe('HomeQuickActions', () => {
  const handlers = () => ({
    onAddExpense: vi.fn(),
    onAddExpenseLong: vi.fn(),
    onSettleUp: vi.fn(),
    onRemind: vi.fn(),
  });

  it('strip: all actions, create group (measured), settle, add', async () => {
    const h = handlers();
    const onCreateGroup = vi.fn();
    const m = await mount(<HomeQuickActions {...h} onCreateGroup={onCreateGroup} radius={8} />);
    await m.press(t.allActions.open);
    expect(st.push).toHaveBeenCalledWith('/actions');
    await m.press(t.newGroup);
    expect(onCreateGroup).toHaveBeenCalledWith(null);
    await m.press(t.homeDash.settleUp);
    expect(h.onSettleUp).toHaveBeenCalled();
    await m.press(t.homeDash.addExpense);
    expect(h.onAddExpense).toHaveBeenCalled();
    await m.unmount();
  });

  it('strip variants: friends first, join, credits instead of settle, no settle', async () => {
    const h = handlers();
    st.credits = {
      label: 'Credits',
      accessibilityLabel: 'Credits 3',
      badge: '3',
      onPress: vi.fn(),
    };
    const m = await mount(
      <HomeQuickActions {...h} leadWithFriends onJoin={vi.fn()} radius={8} tile />,
    );
    expect(m.text()).toContain(t.friends);
    expect(m.text()).toContain(t.homeToday.joinGroupShort);
    await m.press('Credits 3');
    expect(st.credits.onPress).toHaveBeenCalled();
    await m.unmount();
    st.credits = null;
    const n = await mount(<HomeQuickActions {...h} canSettle={false} radius={8} />);
    expect(n.text()).not.toContain(t.homeDash.settleUp);
    expect(n.text()).toContain(t.friends);
    await n.unmount();
  });

  it('inline row: remind, create, more, settle / credits, add', async () => {
    const h = handlers();
    const onCreateGroup = vi.fn();
    const m = await mount(
      <HomeQuickActions {...h} inline onCreateGroup={onCreateGroup} radius={8} />,
    );
    await m.press(t.homeToday.remind);
    expect(h.onRemind).toHaveBeenCalled();
    await m.press(t.newGroup);
    expect(onCreateGroup).toHaveBeenCalled();
    await m.press(t.allActions.open);
    expect(st.push).toHaveBeenCalledWith('/actions');
    await m.press(t.homeDash.settleUp);
    expect(h.onSettleUp).toHaveBeenCalled();
    await m.unmount();
    st.credits = { label: 'Credits', accessibilityLabel: 'Credits 5', onPress: vi.fn() };
    const n = await mount(<HomeQuickActions {...h} inline radius={8} />);
    expect(n.byLabel('Credits 5')).not.toBeNull();
    await n.unmount();
    st.credits = null;
    const o = await mount(<HomeQuickActions {...h} inline canSettle={false} radius={8} />);
    expect(o.text()).not.toContain(t.homeDash.settleUp);
    await o.unmount();
  });
});

describe('CollectPayTiles', () => {
  const d = t.homeDash;
  it('opens each side; settled and loading states', async () => {
    const data = {
      collect: { amount: 12000n, people: 2 },
      pay: { amount: 0n, people: 0 },
      others: [{ currency: 'EUR', owed: 500n, owing: 0n }],
    };
    const m = await mount(
      <CollectPayTiles data={data} currency="USD" locale="en-US" hidden={false} loading={false} />,
    );
    expect(m.text()).toContain(d.allSettled);
    await m.press(new RegExp(`^${d.toCollect}`));
    expect(st.push).toHaveBeenCalledWith('/needs?only=owed&currency=USD');
    await m.unmount();
    const n = await mount(
      <CollectPayTiles data={data} currency="USD" locale="en-US" hidden loading />,
    );
    expect(n.text()).not.toContain(d.allSettled);
    await n.unmount();
  });
});

describe('SnapshotNeeds', () => {
  it('rows of each kind open their target; empty says nothing needs you', async () => {
    const snapshot = {
      needsTotal: 3,
      needs: [
        {
          key: 'a',
          title: 'Rent',
          memberLabel: '20 Dec',
          amountText: '$50',
          directionLabel: 'Mark paid',
          icon: 'home-outline',
          href: '/personal/upcoming',
        },
        {
          key: 'b',
          title: 'Late',
          memberLabel: '1 Dec',
          amountText: '$5',
          directionLabel: 'Pay',
          icon: 'alert-circle-outline',
          strong: true,
        },
        {
          key: 'c',
          title: 'Asha',
          memberLabel: t.youAreOwed,
          amountText: '$9',
          directionLabel: 'Remind',
          icon: 'person-outline',
          href: '/friends/person/a',
        },
        {
          key: 'd',
          title: 'Bo',
          memberLabel: t.youOwe,
          amountText: '$3',
          directionLabel: 'Pay',
          icon: 'person-outline',
        },
        {
          key: 'e',
          title: '2 to review',
          memberLabel: '',
          amountText: '',
          directionLabel: 'Review',
        },
      ],
    };
    const m = await mount(<SnapshotNeeds snapshot={snapshot as never} hidden />);
    expect(m.text()).toContain('Rent');
    await m.press('Rent');
    expect(st.push).toHaveBeenCalledWith('/personal/upcoming');
    await m.press('Late');
    await m.press(t.homeToday.seeAll);
    expect(st.push).toHaveBeenLastCalledWith('/needs');
    await m.unmount();
    const n = await mount(
      <SnapshotNeeds snapshot={{ needs: [], needsTotal: 0 } as never} hidden={false} />,
    );
    expect(n.text()).toContain(t.homeToday.nothingNeeds);
    await n.unmount();
  });
});

describe('HomeSpendingCard', () => {
  it('loading, hidden and a figure', async () => {
    for (const p of [
      { loading: true, hidden: false },
      { loading: false, hidden: true },
      { loading: false, hidden: false },
    ]) {
      const m = await mount(
        <HomeSpendingCard
          txns={[]}
          budgets={[]}
          month="2026-12"
          currency="USD"
          spent={-4200n}
          locale="en-US"
          {...p}
        />,
      );
      expect(m.el.innerHTML.length).toBeGreaterThan(0);
      await m.unmount();
    }
  });
});

describe('balance cards', () => {
  const base = {
    owed: 1000n,
    owing: 300n,
    currency: 'USD',
    locale: 'en-US',
    onToggleHide: vi.fn(),
    settling: false,
    loading: false,
  };
  it('plain card: owed, owe, settled, catching up, hidden', async () => {
    for (const p of [
      { net: 700n, hidden: false },
      { net: -700n, hidden: true },
      { net: 0n, hidden: false, settling: true },
      { net: 0n, hidden: false, loading: true, catchUp: { total: 4, loaded: 1 } },
    ]) {
      const m = await mount(<PlainBalanceCard {...base} {...p} footer={<Text>foot</Text>} />);
      expect(m.text()).toContain('foot');
      await m.unmount();
    }
    const m = await mount(<PlainBalanceCard {...base} net={5n} hidden={false} />);
    expect(m.text()).toContain(t.homeDash.totalOwed);
    await m.unmount();
  });

  it('scenic card: variants', async () => {
    for (const p of [
      { net: 700n, hidden: false, owedGroups: 2, owingGroups: 1 },
      { net: -700n, hidden: true },
      { net: 0n, hidden: false, settling: true, label: 'Custom', amountText: '$1' },
      { net: 0n, hidden: false, loading: true, catchUp: { total: 4, loaded: 1 } },
    ]) {
      const props = { ...base, ...p } as unknown as Parameters<typeof ScenicBalanceCard>[0];
      const m = await mount(<ScenicBalanceCard {...props} />);
      expect(m.el.innerHTML.length).toBeGreaterThan(0);
      await m.unmount();
    }
  });
});

describe('hero backgrounds', () => {
  it('home hero: scrims by brightness, photos, nothing at zero height', async () => {
    expect(scrimColorsFor('morning')).toHaveLength(3);
    expect(scrimColorsFor('night')).toHaveLength(3);
    for (const hero of ['morning', 'night', 'rainy'] as const) {
      const m = await mount(
        <HomeHeroBackground
          hero={hero}
          height={300}
          photoHeight={200}
          scrimHeight={80}
          pageColor="#fff"
        />,
      );
      expect(m.el.innerHTML.length).toBeGreaterThan(0);
      await m.unmount();
    }
    const z = await mount(
      <HomeHeroBackground
        hero="morning"
        height={0}
        photoHeight={200}
        scrimHeight={80}
        pageColor="#fff"
      />,
    );
    expect(z.el.innerHTML).toBe('');
    await z.unmount();
  });

  it('personal hero and glass surface', async () => {
    const m = await mount(
      <PersonalHeroBackground scene={Scene.Night} height={300} horizon={200} pageColor="#fff" />,
    );
    expect(m.el.innerHTML.length).toBeGreaterThan(0);
    await m.unmount();
    const z = await mount(
      <PersonalHeroBackground scene={Scene.Night} height={0} horizon={200} pageColor="#fff" />,
    );
    expect(z.el.innerHTML).toBe('');
    await z.unmount();
    for (const p of [{}, { folderTab: true }, { folderTab: true, joinBelow: true }]) {
      const g = await mount(
        <GlassSurface {...p} blurTarget={{ current: null }}>
          <Text>glass</Text>
        </GlassSurface>,
      );
      expect(g.text()).toBe('glass');
      await g.unmount();
    }
  });
});
