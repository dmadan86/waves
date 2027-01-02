// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { activeStrings } from '@/i18n';
import { SpacesGrid, buildGroupRow } from '@/components/home/HomeSpaces';

import { mount } from './covD-mount';

const st = vi.hoisted(() => ({
  push: vi.fn(),
  navigate: vi.fn(),
  switchTab: vi.fn(),
  captures: [] as unknown[],
  justAdded: null as string | null,
  investments: [] as unknown[],
  anchor: vi.fn(),
}));

vi.mock('@/lib/navigation', () => ({
  router: { push: (p: unknown) => st.push(p), navigate: (p: unknown) => st.navigate(p) },
  switchTab: (p: unknown) => st.switchTab(p),
}));
vi.mock('@/data/hooks', () => ({ useCaptures: () => ({ data: st.captures }) }));
vi.mock('@/data/personalWealth', () => ({
  usePersonalWealth: () => ({ investments: st.investments }),
}));
vi.mock('@/lib/importProgress', () => ({ useImportedGroupId: () => st.justAdded }));
vi.mock('@/lib/voiceSpaceStore', () => ({
  useVoiceNewCount: () => (id: string) => (id === 'g3' ? 2 : 0),
  useVoiceDefaultSpace: () => ({ defaultId: 'g2' }),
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
vi.mock('@/components/personal/AskCard', () => ({ AskCard: () => null }));

const t = activeStrings();
const h = t.homeToday;

const group = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  name: `Group ${id}`,
  type: 'trip',
  ledger_mode: null,
  created_at: '2020-01-01T00:00:00Z',
  default_currency: 'USD',
  cover_emoji: null,
  cover_color: null,
  event_template: null,
  custom_tag: null,
  isDemo: false,
  ...over,
});

const summary = {
  balanceFor: (id: string) => (id === 'g1' ? 500n : id === 'g2' ? -300n : 0n),
  membersFor: () => [],
  memberCountFor: () => 3,
  hasPending: (id: string) => id === 'g1',
  hasLedger: () => false,
} as never;

const ledger = {
  txns: [] as never[],
  recurrings: [] as never[],
  budgets: [] as never[],
  currency: 'USD',
  today: '2026-12-17',
};

const grid = (over: Record<string, unknown> = {}) => (
  <SpacesGrid
    groups={
      [
        group('g1'),
        group('g2'),
        group('g3', { created_at: new Date().toISOString() }),
        group('h1', { type: 'home' }),
        group('d1', { isDemo: true }),
      ] as never
    }
    summary={summary}
    viewerId="v"
    pool={new Map([['h1', { left: 1200n, nextBill: null, spent: 0n, currency: 'USD' }]]) as never}
    ledger={ledger}
    hidden={false}
    personalHidden={false}
    locale="en-US"
    newUser={false}
    unreadGroups={new Set(['g1'])}
    onNewSpace={() => undefined}
    onNewGroup={() => undefined}
    {...over}
  />
);

beforeEach(() => {
  for (const f of [st.push, st.navigate, st.switchTab, st.anchor]) f.mockClear();
  st.captures = [];
  st.justAdded = null;
  st.investments = [];
});

describe('SpacesGrid', () => {
  it('draws groups, pinned family first, reports a snapshot, and its links work', async () => {
    st.captures = [{ target_group_id: 'g1' }, { target_group_id: 'g1' }, { target_group_id: null }];
    st.justAdded = 'g3';
    const snap = vi.fn();
    const onNewSpace = vi.fn();
    const m = await mount(grid({ onSnapshot: snap, onNewSpace, middle: <></> }));
    const txt = m.text();
    expect(txt).toContain('Group g1');
    expect(txt.indexOf('Group h1')).toBeLessThan(txt.indexOf('Group g1'));
    expect(snap).toHaveBeenCalled();
    const [personal, rows] = snap.mock.calls[0] as [
      { key: string },
      { key: string; family: boolean }[],
    ];
    expect(personal.key).toBe('personal');
    expect(rows.find((r) => r.key === 'h1')?.family).toBe(true);
    await m.press(h.addSpace);
    expect(onNewSpace).toHaveBeenCalled();
    await m.press(h.seeAll);
    expect(st.navigate).toHaveBeenCalledWith('/groups');
    await m.press(t.people.viewDetails);
    expect(st.switchTab).toHaveBeenCalledWith('/(tabs)/me');
    await m.press(`${h.savings}, ${t.add}`);
    expect(st.push).toHaveBeenCalledWith('/personal/setup');
    await m.press(`${h.toolInvestments}, ${t.add}`);
    expect(st.push).toHaveBeenCalledWith('/investments/add');
    await m.press(/^Group g2/);
    expect(st.push).toHaveBeenCalledWith('/group/g2');
    await m.unmount();
  });

  it('keeps family spaces out of the Groups list, in their own part', async () => {
    const storedRow = (key: string, family: boolean) => ({
      key,
      title: `Group ${key}`,
      memberLabel: '2',
      amountText: '$1',
      directionLabel: '',
      family,
    });
    const stored = { groups: [storedRow('h1', true), storedRow('g1', false)] };
    for (const over of [{}, { stored }]) {
      const m = await mount(grid(over));
      const order = [h.family, 'Group h1', h.spaces, 'Group g1'].map((s) => m.text().indexOf(s));
      expect(order.every((at) => at >= 0)).toBe(true);
      expect([...order].sort((a, b) => a - b)).toEqual(order);
      await m.unmount();
    }
  });

  it('draws only the part that has something in it', async () => {
    const noFamily = await mount(grid({ groups: [group('g1')] }));
    expect(noFamily.text()).not.toContain(h.family);
    await noFamily.press(h.addSpace);
    await noFamily.unmount();
    const onNewSpace = vi.fn();
    const onlyFamily = await mount(grid({ groups: [group('h1', { type: 'home' })], onNewSpace }));
    expect(onlyFamily.text()).not.toContain(h.spaces);
    await onlyFamily.press(h.addSpace);
    expect(onNewSpace).toHaveBeenCalled();
    await onlyFamily.unmount();
  });

  it('new user: three starters', async () => {
    const onNewGroup = vi.fn();
    const m = await mount(grid({ newUser: true, onNewGroup }));
    await m.press(h.startMine);
    expect(st.push).toHaveBeenCalledWith('/personal/setup');
    await m.press(h.startSplit);
    expect(onNewGroup).toHaveBeenCalledWith();
    await m.press(h.startHome);
    expect(onNewGroup).toHaveBeenCalledWith('home');
    await m.unmount();
  });

  it('stored frame: rows from the snapshot, figures pending', async () => {
    const stored = {
      groups: [
        { key: 's1', title: 'Stored one', memberLabel: '2', amountText: '$1', directionLabel: '' },
        {
          key: 's2',
          title: 'Stored demo',
          memberLabel: '2',
          amountText: '$1',
          directionLabel: '',
          isDemo: true,
          balance: '5',
          href: '/x',
        },
      ],
    };
    const m = await mount(grid({ stored, hidden: true }));
    expect(m.text()).toContain('Stored one');
    expect(m.text()).not.toContain(`＋ ${h.savings}`);
    await m.press(/^Stored demo/);
    expect(st.push).toHaveBeenCalledWith('/x');
    await m.unmount();
  });
});

describe('buildGroupRow', () => {
  const env = { nowMs: Date.now(), voiceDefaultId: null, justAddedId: null };
  const base = { summary, viewerId: 'v', drafts: 0, locale: 'en-US', t, env };
  it('pool figures: left, next bill, spent', () => {
    expect(
      buildGroupRow({
        ...base,
        group: group('h1') as never,
        figure: { left: -100n, nextBill: null, spent: 0n, currency: 'USD' } as never,
      }).directionLabel,
    ).toBe(h.leftPool);
    expect(
      buildGroupRow({
        ...base,
        group: group('h1') as never,
        figure: {
          left: null,
          nextBill: { amount: 900n, date: '2026-12-20' },
          spent: 0n,
          currency: 'USD',
        } as never,
      }).amountText,
    ).toContain('9');
    expect(
      buildGroupRow({
        ...base,
        group: group('h1') as never,
        figure: { left: null, nextBill: null, spent: -700n, currency: 'USD' } as never,
      }).directionLabel,
    ).toBe(h.spentPool);
  });

  it('balances and tags', () => {
    const owed = buildGroupRow({
      ...base,
      group: group('g1') as never,
      figure: undefined,
      drafts: 2,
    });
    expect(owed.directionLabel).toBe(t.group.rowOwed);
    expect(owed.pendingLabel).toBe(t.pendingConfirmation);
    expect(owed.draftLabel).toBeTruthy();
    expect(buildGroupRow({ ...base, group: group('g2') as never, figure: undefined }).tone).toBe(
      'owe',
    );
    expect(
      buildGroupRow({
        ...base,
        group: group('z', { default_currency: null }) as never,
        figure: undefined,
      }).directionLabel,
    ).toBe(t.group.rowSettled);
    expect(
      buildGroupRow({
        ...base,
        env: { ...env, voiceDefaultId: 'g2' },
        group: group('g2') as never,
        figure: undefined,
      }).tag,
    ).toBe(t.spaces.defaultTag);
  });
});
