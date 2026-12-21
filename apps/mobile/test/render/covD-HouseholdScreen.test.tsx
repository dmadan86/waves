// @vitest-environment happy-dom
import { createElement as ce, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { HouseholdScreen } from '@/components/household/HouseholdScreen';

import { STRINGS_BY_LANGUAGE } from '@/i18n';

import { fakeClock } from './covD-F5-util';
import { mount } from './covD-mount';

const en = STRINGS_BY_LANGUAGE.en;
const hs = en.hhome;

const h = vi.hoisted(() => ({
  hh: undefined as string | undefined,
  push: vi.fn(),
  back: vi.fn(),
  bar: vi.fn(),
  hidden: false,
  pool: false,
  balance: -1500n,
  settled: false,
  hasGroup: true,
  budget: 40000n as bigint | null,
  write: vi.fn(async () => undefined),
  markPaid: vi.fn(async () => undefined),
  toast: vi.fn(),
}));

vi.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ hh: h.hh }),
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
  router: { push: vi.fn(), back: vi.fn(), replace: vi.fn() },
  useFocusEffect: () => {},
  usePathname: () => '/',
  useSegments: () => [],
}));
vi.mock('@/lib/navigation', async (orig) => ({
  ...(await orig<typeof import('@/lib/navigation')>()),
  router: {
    push: (...a: unknown[]) => h.push(...a),
    back: () => h.back(),
    replace: vi.fn(),
  },
  runBarMove: (...a: unknown[]) => h.bar(...a),
}));
vi.mock('@/components/wealth/parts', () => ({ useWealthMoney: () => () => '$1' }));
vi.mock('@/lib/amountsHidden', () => ({
  usePersonalAmountsHidden: () => ({ hidden: h.hidden, ready: true, toggle: () => {} }),
}));
vi.mock('@/lib/auth', () => ({
  useViewerId: () => 'viewer-1',
  useAuth: () => ({ profile: null, session: null }),
}));
vi.mock('@/lib/pullRefresh', () => ({
  usePullRefresh: () => ({ refreshing: false, onRefresh: () => {} }),
}));
vi.mock('@/lib/toast', () => ({ useToast: () => ({ show: h.toast }) }));
vi.mock('@waves/ui', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@waves/ui')>()),
  useTabBarClearance: () => 0,
}));
const expense = (id: string, date: string, cat: string | null, created = '2026-12-01') => ({
  id,
  deleted_at: null,
  created_at: created,
  currentVersion: {
    amount: '1000',
    expense_date: date,
    currency: 'USD',
    description: `Exp ${id}`,
    category: cat,
    version_no: 1,
    split_params: { kind: 'equal' },
    shares: [{ member_id: 'm1', amount: '1000' }],
    payers: [{ member_id: 'm1', amount: '1000' }],
  },
});
const ROWS = [
  expense('e1', '2026-12-10', 'food'),
  expense('e2', '2026-12-10', null, '2026-12-11'),
  expense('e3', '2026-12-15', 'rent'),
  expense('e4', '2026-11-03', 'food'),
  { ...expense('e5', '2026-12-01', 'x'), deleted_at: '2026-12-02' },
];
const groupCache = new Map<string, unknown>();
const LOOKUP = new Map([
  ['m1', { id: 'm1', user_id: 'viewer-1', display_name: 'Me' }],
  ['m2', { id: 'm2', user_id: null, display_name: 'Priya', is_ghost: true }],
]);
const PLANS = [
  {
    id: 'p1',
    memberId: 'm1',
    label: 'Pay',
    kind: 'salary',
    dayOfMonth: 1,
    amount: 200000n,
    currency: 'USD',
    active: true,
    pending: false,
  },
];
const HL = {
  txns: [
    {
      id: 'e2',
      date: '2026-12-10',
      amount: 1000n,
      currency: 'USD',
      category: null,
      kind: 'expense',
      note: 'x',
      loanId: null,
    },
  ],
  budgets: [],
};
const NONE: never[] = [];
const PL = { txns: NONE, recurrings: NONE };
const WEALTH = { properties: NONE, tenancies: NONE };
vi.mock('@/data/hooks', () => ({
  memberLookup: () => LOOKUP,
  useGroupRealtime: () => {},
  useGroup: () => {
    const key = `${h.hasGroup}:${h.pool}`;
    let g = groupCache.get(key);
    if (!g) {
      g = {
        group: {
          data: h.hasGroup
            ? {
                id: 'family-1',
                type: h.pool ? 'pool' : 'family',
                default_currency: 'USD',
                split_mode: h.pool ? 'pool' : null,
              }
            : undefined,
        },
        everyone: { data: [] },
        members: { data: [] },
        expenses: { rows: ROWS },
      };
      groupCache.set(key, g);
    }
    return g;
  },
  useGroupBudget: () => ({ data: h.budget === null ? null : { amountMinor: h.budget } }),
  useGroupLedger: () => ({
    transfers: [{ from: 'm1', to: 'm2', currency: 'USD' }],
    myMemberId: 'm1',
    myBalance: h.balance,
    groupSettled: h.settled,
    myCurrency: 'USD',
  }),
  useWriteExpense: () => ({ mutateAsync: h.write }),
}));
const rules = [
  {
    id: 'r1',
    groupId: 'family-1',
    createdBy: 'm1',
    description: 'Power',
    category: 'utilities',
    currency: 'USD',
    amount: 3000n,
    splitParams: {},
    participants: ['m1'],
    payers: { m1: 3000n },
    notes: null,
    nextDate: '2026-12-15',
    endDate: null,
    status: 'active',
    lastGeneratedOn: null,
    cadence: 'monthly',
    interval: 1,
    secondDay: null,
    anchorDate: '2026-01-15',
  },
  {
    id: 'r2',
    groupId: 'family-1',
    createdBy: 'm1',
    description: 'Water',
    category: 'utilities',
    currency: 'USD',
    amount: 1000n,
    splitParams: {},
    participants: ['m1'],
    payers: { m2: 1000n },
    notes: null,
    nextDate: '2026-12-17',
    endDate: null,
    status: 'active',
    lastGeneratedOn: null,
    cadence: 'monthly',
    interval: 1,
    secondDay: null,
    anchorDate: '2026-01-17',
  },
  {
    id: 'r3',
    groupId: 'family-1',
    createdBy: 'm1',
    description: 'Phone',
    category: 'utilities',
    currency: 'USD',
    amount: 1000n,
    splitParams: {},
    participants: ['m1'],
    payers: { m1: 1000n },
    notes: null,
    nextDate: '2026-12-20',
    endDate: null,
    status: 'active',
    lastGeneratedOn: null,
    cadence: 'monthly',
    interval: 1,
    secondDay: null,
    anchorDate: '2026-01-20',
  },
];
vi.mock('@/data/groupRecurring', () => ({
  useGroupRecurring: () => ({ rules }),
  useMarkBillPaid: () => h.markPaid,
  useUpdateGroupRecurring: () => ({ mutateAsync: async () => {} }),
  occurrenceIds: async (ruleId: string) => ({ expenseId: ruleId === 'r3' ? 'e3' : 'none' }),
}));
vi.mock('@/data/groupIncome', () => ({
  useGroupIncome: () => ({ plans: PLANS }),
}));
vi.mock('@/data/householdLedger', () => ({
  useHouseholdLedger: () => HL,
}));
vi.mock('@/data/personal', () => ({
  todayIso: () => '2026-12-17',
  useGroupRecords: () => NONE,
  usePersonalLedger: () => PL,
}));
vi.mock('@/data/blocked', () => ({
  useBlockedUsers: () => ({ blockedIds: NONE, isBlocked: () => false }),
}));
vi.mock('@/data/personalWealth', () => ({
  usePersonalWealth: () => WEALTH,
}));
vi.mock('@/components/calm/useRentActions', () => ({ useRentActions: () => ({}) }));
const btn = (label: string, onClick?: () => void) =>
  ce('button', { key: label, 'aria-label': label, onClick }, label);
vi.mock('@/components/dashboard/DashboardScreen', () => ({
  DashboardScreen: (p: {
    children: ReactNode;
    card: (r: unknown) => ReactNode;
    overlays: ReactNode;
    header: unknown;
  }) => ce('div', null, p.card({ current: null }), p.overlays, p.children),
}));
vi.mock('@/components/home/ScenicBalanceCard', () => ({
  BALANCE_MASK: '•••',
  HomeBalanceCard: (p: { sides: ReactNode; footer: ReactNode; amountText: string }) =>
    ce('div', null, `spent:${p.amountText}`, p.sides, p.footer),
}));
vi.mock('@/components/household/HouseholdTabScreen', () => ({
  useHouseholdDashboardHeader: () => ({ header: () => null, overlays: null }),
  HouseholdTabScreen: (p: {
    children: ReactNode;
    card: () => ReactNode;
    onBell: () => void;
    title: string;
  }) => ce('div', null, `tabscreen:${p.title}`, btn('tab-bell', p.onBell), p.card(), p.children),
}));
vi.mock('@/components/household/HouseholdTabHeader', () => ({
  HouseholdTabHeader: (p: { onBack: () => void; onBell: () => void; title: string }) =>
    ce('div', null, `title:${p.title}`, btn('hdr-back', p.onBack), btn('hdr-bell', p.onBell)),
}));
vi.mock('@/components/personal/PersonalToday', () => ({
  PersonalToday: (p: {
    scope: { needs: ReactNode; go: Record<string, (...a: string[]) => void> };
  }) =>
    ce(
      'div',
      null,
      p.scope.needs,
      Object.entries(p.scope.go).map(([k, f]) =>
        btn(`go:${k}`, () => f('food', '2026-12-01', '2026-12-31')),
      ),
    ),
  CategorizeSheet: (p: { visible: boolean; onPick: (c: string) => void; onClose: () => void }) =>
    p.visible
      ? ce(
          'div',
          null,
          btn('pick-food', () => p.onPick('food')),
          btn('close-cat', p.onClose),
        )
      : null,
  RentNeedRow: () => null,
  UncategorizedNeedRow: (p: { onPick: () => void }) => btn('uncat', p.onPick),
}));
vi.mock('@/components/calm/NeedsYouCard', () => ({
  NeedsYouCard: (p: { title: string; children: ReactNode }) =>
    ce('div', null, `needs:${p.title}`, p.children),
  NeedRow: (p: {
    title: string;
    subtitle: string;
    actions: { label: string; onPress: () => void }[];
  }) =>
    ce(
      'div',
      null,
      `${p.title}|${p.subtitle}`,
      p.actions.map((a) => btn(`need:${p.title}:${a.label}`, a.onPress)),
    ),
}));
vi.mock('@/components/personal/PersonalHomeParts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/components/personal/PersonalHomeParts')>()),
  PrivacyPill: (p: { onPress: () => void }) => btn('privacy', p.onPress),
  MonthPill: () => null,
}));
vi.mock('@/components/FamilyInviteForm', () => ({ FamilyInviteForm: () => null }));

const clickLabel = async (m: Awaited<ReturnType<typeof mount>>, re: RegExp) => {
  const all = Array.from(m.el.querySelectorAll('[aria-label]')).filter((n) =>
    re.test(n.getAttribute('aria-label') ?? ''),
  ) as HTMLElement[];
  for (const n of all) await m.press(n.getAttribute('aria-label')!);
  return all.length;
};

describe('HouseholdScreen (mounted)', () => {
  it('overview: stats, actions, needs, categorize and every go route', async () => {
    const tick = fakeClock();
    h.hh = undefined;
    const m = await mount(<HouseholdScreen groupId="family-1" />);
    expect(m.text()).toContain('spent:');
    expect(m.text()).toContain('needs:');
    expect(m.text()).toContain('You owe');
    expect(await clickLabel(m, /^go:/)).toBe(8);
    expect(h.push).toHaveBeenCalledWith('/group/family-1/expense/food');
    expect(h.bar).toHaveBeenCalled();
    await m.press('uncat');
    await m.press('pick-food');
    expect(h.write).toHaveBeenCalled();
    await m.press('uncat');
    await m.press('close-cat');
    await m.press('privacy');
    expect(h.push).toHaveBeenCalledWith('/group/family-1/members');
    // Mark the due bill paid from the needs card (one ok, one failing).
    h.markPaid.mockRejectedValueOnce(new Error('offline'));
    await clickLabel(m, /^need:Water:/);
    await clickLabel(m, /^need:Power:/);
    expect(h.markPaid).toHaveBeenCalled();
    expect(h.toast).toHaveBeenCalled();
    await clickLabel(m, /^need:You owe/);
    // Every dashboard stat and action button.
    const buttons = Array.from(m.el.querySelectorAll('[role="button"]')) as HTMLElement[];
    for (const b of buttons) {
      tick();
      b.click();
    }
    await m.unmount();
    vi.useRealTimers();
  });

  it('overview variants: owed, settled, pool, hidden, no budget', async () => {
    for (const v of [
      { balance: 2500n, settled: false, pool: false, hidden: false, budget: null },
      { balance: 0n, settled: true, pool: true, hidden: true, budget: 0n },
    ]) {
      Object.assign(h, v);
      const m = await mount(<HouseholdScreen groupId="family-1" />);
      expect(m.text()).toContain('spent:');
      await m.unmount();
    }
    Object.assign(h, {
      balance: -1500n,
      settled: false,
      pool: false,
      hidden: false,
      budget: 40000n,
    });
  });

  it('no group yet renders an empty view', async () => {
    h.hasGroup = false;
    const m = await mount(<HouseholdScreen groupId="family-1" />);
    expect(m.text()).toBe('');
    await m.unmount();
    h.hasGroup = true;
  });

  it('bar planning tab and the local views with back', async () => {
    h.hh = 'planning';
    const m = await mount(<HouseholdScreen groupId="family-1" />);
    expect(m.text()).toContain('tabscreen:');
    await m.press('tab-bell');
    expect(m.text()).toContain('title:');
    await m.press('hdr-back');
    expect(h.back).toHaveBeenCalled();
    await m.unmount();

    h.hh = 'upcoming';
    const u = await mount(<HouseholdScreen groupId="family-1" />);
    expect(u.text()).toContain('title:');
    await u.unmount();

    // Home: Income opens its local view, and Back returns to Home without leaving the route.
    h.hh = undefined;
    h.back.mockClear();
    const o = await mount(<HouseholdScreen groupId="family-1" />);
    const onHome = () => o.text().startsWith('spent:') && !o.text().includes('title:');
    expect(onHome()).toBe(true);
    await o.press(/^Income /);
    expect(o.text()).toContain(`title:${hs.tabIncome}`);
    // The bell opens the Upcoming view in place.
    await o.press('hdr-bell');
    expect(o.text()).toContain(`title:${hs.tabUpcoming}`);
    await o.press('hdr-back');
    expect(onHome()).toBe(true);
    expect(h.back).not.toHaveBeenCalled();

    // Plan opens Planning; each of its Bills and Income rows opens that view, and Back
    // returns to Home.
    await o.press('Plan');
    expect(o.text()).toContain(`title:${en.personalHome.navPlanning}`);
    const rowLabels = Array.from(o.el.querySelectorAll('[aria-label]'))
      .map((n) => n.getAttribute('aria-label') ?? '')
      .filter((l) => /^(Bills|Income),/.test(l));
    expect(rowLabels.length).toBeGreaterThan(0);
    for (const label of rowLabels) {
      if (!o.text().includes(`title:${en.personalHome.navPlanning}`)) await o.press('Plan');
      await o.press(label);
      expect(o.text()).toContain(`title:${label.startsWith('Bills') ? hs.tabBills : hs.tabIncome}`);
      await o.press('hdr-back');
      expect(onHome()).toBe(true);
    }
    expect(h.back).not.toHaveBeenCalled();
    await o.unmount();
  });
});
