// @vitest-environment happy-dom
import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PersonalToday, RentNeedRow } from '@/components/personal/PersonalToday';
import { activeStrings } from '@/i18n';

import { mountB } from './covD-F3-util';

const TODAY = '2026-06-17';
const txn = (
  id: string,
  date: string,
  amount: bigint,
  category: string | null,
  kind = 'expense',
  note: string | null = null,
) => ({
  id,
  kind,
  amount,
  currency: 'INR',
  category,
  note,
  date,
  loanId: null,
  recurringId: null,
});

const h = vi.hoisted(() => ({
  ledger: {
    txns: [] as unknown[],
    budgets: [] as unknown[],
    recurrings: [] as unknown[],
    loans: [] as unknown[],
  },
  wealth: {
    properties: [] as unknown[],
    tenancies: [] as unknown[],
    investments: [] as unknown[],
  },
  goals: { loaded: true, goals: [] as unknown[] },
  verdict: {} as Record<string, unknown>,
  upcoming: [] as unknown[],
  push: vi.fn(),
  openPlanning: vi.fn(),
  post: vi.fn(async () => undefined),
  mutateAsync: vi.fn(async () => undefined),
  dismiss: vi.fn(),
  forecast: false,
}));
vi.mock('@/lib/navigation', () => ({ router: { push: h.push, back: vi.fn(), navigate: vi.fn() } }));
vi.mock('@/lib/openPlanning', async (orig) => ({
  ...(await orig<object>()),
  openPlanning: h.openPlanning,
}));
vi.mock('@/data/goals', () => ({ useGoals: () => h.goals }));
vi.mock('@/lib/forecast/enabled', () => ({ useForecastEnabled: () => h.forecast }));
vi.mock('@/components/forecast/ForecastHomeCard', () => ({ ForecastHomeCard: () => null }));
vi.mock('@/data/personal', async (orig) => ({
  ...(await orig<object>()),
  usePersonalLedger: () => h.ledger,
  useUpsertPersonalRecord: () => ({ mutateAsync: h.mutateAsync }),
}));
vi.mock('@/data/personalWealth', () => ({
  usePersonalWealth: () => h.wealth,
  useWealthWrites: () => ({}),
}));
vi.mock('@/data/postRecurring', () => ({ usePostRecurring: () => ({ post: h.post }) }));
vi.mock('@/lib/auth', () => ({
  useViewerId: () => 'v1',
  useAuth: () => ({ session: null, isGuest: true, profile: { country_code: 'IN' } }),
}));
vi.mock('@/lib/dismissed', () => ({
  useDismissed: () => ({ dismissed: false, dismiss: h.dismiss }),
}));
vi.mock('@/lib/useMonthVerdict', () => ({ useMonthVerdict: () => h.verdict }));
vi.mock('@/components/personal/PersonalHomeParts', async (orig) => ({
  ...(await orig<object>()),
  usePersonalUpcoming: () => h.upcoming,
}));
vi.mock('@/components/IncomeSource', () => ({
  useSourceLabel: () => (c: string | null) => (c ? `src:${c}` : null),
}));
vi.mock('@/components/Category', async () => {
  const rn = await import('react-native');
  return {
    CategoryBadge: () => null,
    CategoryPicker: ({ onChange }: { onChange: (k: string) => void }) =>
      createElement(
        rn.Pressable,
        {
          accessibilityRole: 'button',
          accessibilityLabel: 'pick-food',
          onPress: () => onChange('food'),
        },
        createElement(rn.Text, null, 'food'),
      ),
  };
});

const t = activeStrings();
const p = t.period;
const c = t.calm;

const verdict = (over: Record<string, unknown> = {}) => ({
  status: 'onTrack',
  spent: 300000n,
  pool: 1000000n,
  paceLine: 500000n,
  safeToday: 20000n,
  projection: 150000n,
  left: 700000n,
  monthEnd: '2026-06-30',
  groups: [],
  entries: 4,
  nudge: { kind: 'over', category: 'food', fixes: true, amount: 5000n, skip: 2, typical: 3000n },
  ...over,
});

beforeEach(() => {
  h.ledger = {
    txns: [
      txn('t1', '2026-06-17', 12000n, 'food', 'expense', 'Lunch'),
      txn('t2', '2026-06-16', 5000n, null, 'expense', 'Mystery'),
      txn('t3', '2026-06-15', 2500n, null),
      txn('t4', '2026-06-01', 500000n, 'salary', 'income'),
      txn('t5', '2026-05-20', 40000n, 'food'),
      txn('t6', '2026-06-10', 30000n, 'shopping'),
    ],
    budgets: [
      { id: 'b1', category: null, limit: 100000n, currency: 'INR' },
      { id: 'b2', category: 'food', limit: 10000n, currency: 'INR' },
    ],
    recurrings: [
      {
        id: 'r1',
        txnKind: 'expense',
        amount: 99900n,
        currency: 'INR',
        category: 'bills',
        note: 'Phone',
        cadence: 'monthly',
        interval: 1,
        secondDay: null,
        anchorDate: '2026-05-10',
        nextDate: '2026-06-10',
        endDate: null,
        autoPost: false,
        active: true,
      },
      {
        id: 'r2',
        txnKind: 'expense',
        amount: 50000n,
        currency: 'INR',
        category: 'rent',
        note: null,
        cadence: 'monthly',
        interval: 1,
        secondDay: null,
        anchorDate: '2026-05-17',
        nextDate: '2026-06-17',
        endDate: null,
        autoPost: false,
        active: true,
      },
      {
        id: 'r3',
        txnKind: 'expense',
        amount: 1000n,
        currency: 'INR',
        category: null,
        note: 'Gym',
        cadence: 'monthly',
        interval: 1,
        secondDay: null,
        anchorDate: '2026-05-12',
        nextDate: '2026-06-12',
        endDate: null,
        autoPost: false,
        active: true,
      },
      {
        id: 'r4',
        txnKind: 'expense',
        amount: 2000n,
        currency: 'INR',
        category: null,
        note: 'Wifi',
        cadence: 'monthly',
        interval: 1,
        secondDay: null,
        anchorDate: '2026-05-14',
        nextDate: '2026-06-14',
        endDate: null,
        autoPost: false,
        active: true,
      },
    ],
    loans: [],
  };
  h.wealth.investments = [];
  h.goals = { loaded: true, goals: [] };
  h.verdict = verdict();
  h.upcoming = [
    {
      key: 'u1',
      kind: 'bill',
      tone: 'brand',
      inDays: 1,
      date: '2026-06-18',
      title: 'Water',
      amount: 500n,
      currency: 'INR',
    },
    {
      key: 'u2',
      kind: 'bill',
      tone: 'brand',
      inDays: -1,
      date: '2026-06-16',
      category: 'bills',
      income: true,
    },
  ];
  for (const f of [h.push, h.post, h.mutateAsync, h.dismiss, h.openPlanning]) f.mockClear();
});

describe('PersonalToday', () => {
  it('home: no verdict tip, needs, budget, latest entries, coming up', async () => {
    const m = await mountB(<PersonalToday today={TODAY} currency="INR" />);
    expect(m.text()).toContain(p.latest);
    expect(m.text()).toContain('Lunch');
    expect(m.text()).toContain(p.overallBudget);
    // The over-usual tip under the Ask card was removed: it confused more than it helped.
    expect(m.find(new RegExp(`^${t.verdict.notNow}, `))).toBeFalsy();
    // needs: show more, and the list stays expanded for the actions below
    await m.press(new RegExp('^' + c.showMore.split('{n}')[0]));
    expect(m.find(c.showLess)).toBeTruthy();
    // Mark paid on a bill
    const paid = m.all(new RegExp(`^${c.markPaid}, `));
    expect(paid.length).toBeGreaterThan(0);
    await m.press(new RegExp(`^${c.markPaid}, `));
    expect(h.post).toHaveBeenCalled();
    // pick a category for the uncategorised entries
    expect(h.mutateAsync).not.toHaveBeenCalled();
    await m.press(c.pickCategory);
    await m.press('pick-food');
    expect(h.mutateAsync).toHaveBeenCalledTimes(1);
    expect(h.mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        recordId: 't2',
        data: expect.objectContaining({ category: 'food' }),
      }),
    );
    await m.press(`${c.review}, ${p.overallBudget}`);
    expect(h.openPlanning).toHaveBeenCalledWith('budgets');
    await m.press('Lunch');
    expect(h.push).toHaveBeenCalledWith({ pathname: '/personal/entry', params: { id: 't1' } });
    await m.press(p.allTransactions);
    expect(h.push).toHaveBeenCalledWith('/personal/transactions');
    await m.unmount();
  });

  it('breakdown: week bars to a day, then month categories and year', async () => {
    h.verdict = verdict({ nudge: { kind: 'lighter', amount: 1000n } });
    const m = await mountB(<PersonalToday today={TODAY} currency="INR" />);
    await m.press(t.verdict.seeBreakdown + ' ›');
    expect(m.text()).toContain(p.spentWeek);
    await m.press(p.day);
    expect(m.text()).toContain(p.spentToday);
    expect(m.text()).toContain(p.entries);
    await m.press(p.month);
    expect(m.text()).toContain(p.spentMonth);
    expect(m.text()).toContain(p.topCategories);
    await m.press(p.reports);
    expect(h.push).toHaveBeenCalledWith('/personal/spending');
    await m.press(new RegExp('^src:shopping|Shopping'), 0);
    await m.press(fill2(p.prev, p.unitMonth));
    expect(m.text()).toContain(p.spentPast);
    await m.press(p.year);
    expect(m.text()).toContain(p.spentYear);
    await m.press(t.verdict.hideBreakdown);
    await m.unmount();
  });

  it('an empty ledger asks for the first expense; a shared scope routes its own way', async () => {
    h.ledger = { txns: [], budgets: [], recurrings: [], loans: [] };
    h.upcoming = [];
    h.verdict = verdict({ status: 'noIncome', nudge: null, safeToday: null });
    const go = {
      entry: vi.fn(),
      add: vi.fn(),
      transactions: vi.fn(),
      reports: vi.fn(),
      calendar: vi.fn(),
      budgets: vi.fn(),
      income: vi.fn(),
    };
    const m = await mountB(<PersonalToday today={TODAY} currency="INR" />);
    expect(m.text()).toContain(p.emptyTitle);
    await m.press(t.personal.addExpense);
    await m.press(t.verdict.addIncome);
    expect(h.push).toHaveBeenCalled();
    await m.unmount();
    const scope = {
      txns: [txn('s1', '2026-06-17', 1000n, 'food', 'expense', 'Milk')],
      budgets: [],
      upcoming: [
        { key: 'h1', inDays: 0, date: '2026-06-17', title: 'Maid', amount: 3000n, currency: 'INR' },
      ],
      monthlyIncome: 100000n,
      paidTxns: [txn('s1', '2026-06-17', 1000n, 'food', 'expense', 'Milk')],
      askSpace: 'g1',
      payments: [],
      hasPayments: false,
      needs: 'All set here',
      go,
    };
    const m2 = await mountB(
      <PersonalToday today={TODAY} currency="INR" scope={scope as never} bare />,
    );
    expect(m2.text()).toContain('All set here');
    expect(m2.text()).toContain('Maid');
    await m2.press(t.verdict.addIncome);
    expect(go.income).toHaveBeenCalled();
    await m2.press('Milk');
    expect(go.entry).toHaveBeenCalledWith('s1');
    await m2.press(t.verdict.seeBreakdown + ' ›');
    await m2.press(p.month);
    expect(m2.text()).toContain(p.income);
    await m2.unmount();
  });
});

describe('the money cards on Home', () => {
  const r = t.recurringPay;
  const goal = {
    id: 'goal-1',
    name: 'Goa',
    currency: 'INR',
    target: 100000n,
    saved: 25000n,
    dueDate: '2027-01-01',
    startFrom: null,
    priority: null,
  };

  it('with nothing yet, each opens its picker', async () => {
    h.ledger = { txns: [], budgets: [], recurrings: [], loans: [] };
    const m = await mountB(<PersonalToday today={TODAY} currency="INR" />);
    await m.press(`${r.title}. ${r.cardAsk}`);
    expect(h.push).toHaveBeenLastCalledWith({ pathname: '/recurring-payments', params: {} });
    await m.press(`${r.loans.title}. ${r.loans.card}`);
    expect(h.push).toHaveBeenLastCalledWith({ pathname: '/loans/pick', params: {} });
    await m.press(`${r.investments.title}. ${r.investments.card}`);
    expect(h.push).toHaveBeenLastCalledWith({ pathname: '/investments/pick', params: {} });
    expect(m.text()).toContain(r.goals.emptyTitle);
    await m.unmount();
  });

  it('with records, each says what is there and opens its list', async () => {
    h.ledger.loans = [
      { id: 'l1', status: 'active', counterpart: 'HSBC', kind: 'bank', direction: 'borrowed' },
      { id: 'l2', status: 'active', counterpart: 'Sam', direction: 'lent' },
      { id: 'l3', status: 'closed', counterpart: 'Old', direction: 'lent' },
    ];
    h.wealth.investments = [{ id: 'i1', status: 'active', name: 'Zerodha', type: 'stocks' }];
    h.goals = { loaded: true, goals: [goal] };
    const m = await mountB(<PersonalToday today={TODAY} currency="INR" />);
    await m.press(`${r.title}. ${r.cardDue.replace('{name}', 'Phone')}`);
    expect(h.openPlanning).toHaveBeenLastCalledWith('recurring');
    await m.press(`${r.loans.title}. HSBC and 1 more`);
    expect(h.openPlanning).toHaveBeenLastCalledWith('loans');
    await m.press(`${r.investments.title}. Zerodha`);
    expect(h.push).toHaveBeenLastCalledWith({ pathname: '/investments', params: {} });
    await m.press(/^Goa, /);
    expect(h.push).toHaveBeenLastCalledWith({ pathname: '/goals', params: { goal: 'goal-1' } });
    await m.unmount();
  });

  it('in a shared space, everything stays in that space', async () => {
    const scope = {
      txns: [],
      budgets: [],
      upcoming: [],
      paidTxns: [],
      payments: [],
      hasPayments: false,
      askSpace: 'g1',
      recordsSpace: 'g1',
      needs: null,
      go: {},
    };
    const m = await mountB(
      <PersonalToday today={TODAY} currency="INR" scope={scope as never} bare />,
    );
    const params = { space: 'g1' };
    await m.press(`${r.title}. ${r.cardPosts}`);
    expect(h.push).toHaveBeenLastCalledWith({ pathname: '/recurring-payments', params });
    await m.press(`${r.loans.title}. ${r.loans.card}`);
    expect(h.push).toHaveBeenLastCalledWith({ pathname: '/loans/pick', params });
    await m.press(r.goals.seeAll);
    expect(h.push).toHaveBeenLastCalledWith({ pathname: '/goals', params });
    await m.unmount();
  });
});

describe('RentNeedRow', () => {
  it('reminds and marks received', async () => {
    const actions = { remind: vi.fn(), markReceived: vi.fn() };
    const item = {
      key: 'r',
      unit: 'Flat 2',
      amount: 2000000n,
      currency: 'INR',
      tenant: 'Ravi',
      inDays: -3,
    };
    const m = await mountB(<RentNeedRow item={item as never} actions={actions as never} />);
    await m.press(c.remind);
    await m.press(c.markReceived);
    expect(actions.remind).toHaveBeenCalled();
    expect(actions.markReceived).toHaveBeenCalled();
    await m.rerender(
      <RentNeedRow item={{ ...item, inDays: 0 } as never} actions={actions as never} />,
    );
    expect(m.text()).toContain('Ravi');
    await m.unmount();
  });
});

function fill2(s: string, unit: string): string {
  return s.replace('{unit}', unit);
}
