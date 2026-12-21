// @vitest-environment happy-dom
import { createElement, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  BillsTab,
  BudgetCard,
  IncomeTab,
  PlanningTab,
  RecentRow,
  UpcomingTab,
  type HouseholdData,
} from '@/components/household/HouseholdTabs';

import { mount } from './covD-mount';

const h = vi.hoisted(() => ({
  push: vi.fn(),
  mutate: vi.fn(async (_a: unknown) => undefined),
  confirm: vi.fn(async () => true),
}));
vi.mock('@/lib/navigation', () => ({
  router: { push: (...a: unknown[]) => h.push(...a), back: vi.fn(), replace: vi.fn() },
}));
vi.mock('@/data/groupRecurring', () => ({
  useUpdateGroupRecurring: () => ({ mutateAsync: h.mutate }),
}));
vi.mock('@/lib/auth', () => ({
  useAuth: () => ({ profile: null, session: null }),
  useViewerId: () => 'm1',
}));
vi.mock('@/lib/dialog', () => ({ useDialog: () => ({ confirm: h.confirm }) }));
vi.mock('@/lib/useOverflowAnchor', () => ({
  useRowAnchors: () => ({
    ref: () => () => {},
    anchor: null,
    open: (_k: unknown, show: () => void) => show(),
  }),
  useOverflowAnchor: () => ({
    ref: { current: null },
    anchor: null,
    open: (show: () => void) => show(),
  }),
}));
vi.mock('@/components/OverflowMenu', () => ({
  OverflowMenu: ({
    visible,
    items,
  }: {
    visible: boolean;
    items: { label: string; onPress?: () => void }[];
  }) =>
    visible
      ? createElement(
          'div',
          null,
          items.map((it) =>
            createElement(
              'button',
              { key: it.label, 'aria-label': `menu:${it.label}`, onClick: () => it.onPress?.() },
              it.label,
            ),
          ),
        )
      : null,
}));
vi.mock('@/components/FamilyInviteForm', () => ({
  FamilyInviteForm: () => createElement('div', null, 'invite-form') as ReactNode,
}));

const rule = (over: Record<string, unknown>) =>
  ({
    id: 'r1',
    groupId: 'g1',
    createdBy: 'm1',
    description: 'Electricity',
    category: 'utilities',
    currency: 'USD',
    amount: 5000n,
    splitParams: {},
    participants: ['m1'],
    payers: { m1: 5000n },
    notes: null,
    nextDate: '2026-12-25',
    endDate: null,
    status: 'active',
    lastGeneratedOn: null,
    cadence: 'monthly',
    interval: 1,
    secondDay: null,
    anchorDate: '2026-01-05',
    ...over,
  }) as never;

const base = (over: Partial<HouseholdData> = {}): HouseholdData => ({
  groupId: 'g1',
  currency: 'USD',
  hidden: false,
  fmt: (n) => `$${Number(n) / 100}`,
  nameOf: (id) => (id ? 'Asha' : 'Someone'),
  isGhostMember: (id) => id === 'ghost',
  rules: [],
  plans: [],
  upcoming: [],
  spent: 2500n,
  income: 100000n,
  limit: 50000n,
  recent: [],
  perDay: 100n,
  billsMonthly: 5000n,
  onMarkPaid: async () => {},
  onTab: () => {},
  onLedger: () => {},
  ...over,
});

beforeEach(() => {
  h.push.mockClear();
  h.mutate.mockClear();
  h.confirm.mockClear();
});

describe('HouseholdTabs', () => {
  it('BudgetCard with and without a limit opens the budget', async () => {
    const m = await mount(<BudgetCard data={base()} />);
    await m.press(/budget/i);
    expect(h.push).toHaveBeenCalledWith('/group/g1/budget');
    await m.unmount();
    h.push.mockClear();
    const m2 = await mount(<BudgetCard data={base({ limit: null })} />);
    await m2.press(/budget/i);
    expect(h.push).toHaveBeenCalledWith('/group/g1/budget');
    await m2.unmount();
  });

  it('BillsTab groups rules, pauses, resumes and stops via the menu', async () => {
    const rules = [
      rule({}),
      rule({ id: 'r2', description: 'Water', status: 'paused', cadence: 'weekly', interval: 2 }),
      rule({ id: 'r3', description: 'Gone', status: 'stopped' }),
      rule({
        id: 'r4',
        description: 'Netflix',
        category: 'my-custom-tag',
        payers: { m1: 1n, m2: 2n },
      }),
      rule({ id: 'r5', description: 'Misc', category: null }),
    ];
    const m = await mount(<BillsTab data={base({ rules })} />);
    expect(m.text()).toContain('Electricity');
    expect(m.text()).not.toContain('Gone');
    await m.press(/Electricity,/);
    expect(h.push).toHaveBeenCalledWith('/group/g1/recurring-edit?ruleId=r1');
    await m.press('Options for Electricity');
    await m.press(/menu:Pause/);
    expect(h.mutate).toHaveBeenCalledWith({ ruleId: 'r1', patch: { status: 'paused' } });
    await m.press('Options for Water');
    await m.press(/menu:Resume/);
    expect(h.mutate).toHaveBeenCalledWith({ ruleId: 'r2', patch: { status: 'active' } });
    await m.press('Options for Water');
    h.mutate.mockRejectedValueOnce(new Error('boom'));
    await m.press(/menu:Delete/);
    expect(h.confirm).toHaveBeenCalled();
    expect(h.mutate).toHaveBeenCalledWith({ ruleId: 'r2', patch: { status: 'stopped' } });
    await m.press(/Add/);
    expect(h.push).toHaveBeenCalledWith('/group/g1/add-bills');
    await m.unmount();

    const empty = await mount(<BillsTab data={base({ rules: [] })} />);
    expect(empty.text().length).toBeGreaterThan(0);
    await empty.unmount();
  });

  it('UpcomingTab: empty and rows with mark paid', async () => {
    const e = await mount(<UpcomingTab data={base()} />);
    await e.press(/bill/i);
    expect(h.push).toHaveBeenCalledWith('/group/g1/add-bills');
    await e.unmount();

    const onMarkPaid = vi.fn(async () => {
      throw new Error('no');
    });
    const upcoming = [
      {
        key: 'u1',
        kind: 'bill',
        ruleId: 'r1',
        title: 'Rent',
        date: '2026-12-20',
        inDays: -1,
        amount: 1000n,
        currency: 'USD',
        payerId: 'm1',
      },
      {
        key: 'u2',
        kind: 'bill',
        ruleId: 'r2',
        title: 'Gas',
        date: '2026-12-21',
        inDays: 0,
        amount: 1000n,
        currency: 'USD',
        payerId: null,
      },
      {
        key: 'u3',
        kind: 'bill',
        ruleId: 'r3',
        title: 'Phone',
        date: '2026-12-29',
        inDays: 8,
        amount: 1000n,
        currency: 'USD',
        payerId: null,
      },
    ] as never;
    const m = await mount(<UpcomingTab data={base({ upcoming, onMarkPaid })} />);
    expect(m.text()).toContain('Rent');
    const pay = Array.from(m.el.querySelectorAll('[aria-label]')).find((n) =>
      /, Rent$/.test(n.getAttribute('aria-label') ?? ''),
    ) as HTMLElement;
    pay.click();
    await m.press(/^Phone,/);
    expect(onMarkPaid).toHaveBeenCalled();
    expect(h.push).toHaveBeenCalledWith('/group/g1/recurring-edit?ruleId=r3');
    await m.unmount();
  });

  it('IncomeTab: empty and with plans', async () => {
    const e = await mount(<IncomeTab data={base()} />);
    await e.press(/member/i);
    await e.unmount();
    const plans = [
      {
        id: 'p1',
        memberId: 'm1',
        label: '',
        kind: 'salary',
        dayOfMonth: 1,
        amount: 9000n,
        currency: 'USD',
        active: true,
        pending: false,
      },
      {
        id: 'p2',
        memberId: 'ghost',
        label: 'Side gig',
        kind: 'business',
        dayOfMonth: 15,
        amount: 100n,
        currency: 'USD',
        active: false,
        pending: false,
      },
    ] as never;
    const m = await mount(<IncomeTab data={base({ plans })} />);
    expect(m.text()).toContain('Side gig');
    await m.press(/Side gig/);
    expect(h.push).toHaveBeenCalledWith('/group/g1/income-edit?plan=p2');
    const add = Array.from(m.el.querySelectorAll('[role="button"]')) as HTMLElement[];
    add[add.length - 2]!.click();
    await m.unmount();
  });

  it('PlanningTab rows open the tabs', async () => {
    const onTab = vi.fn();
    for (const cardless of [false, true]) {
      const m = await mount(<PlanningTab data={base({ onTab })} cardless={cardless} />);
      const rows = Array.from(m.el.querySelectorAll('[aria-label]')).filter((n) =>
        /\$/.test(n.getAttribute('aria-label') ?? ''),
      ) as HTMLElement[];
      rows.forEach((r) => r.click());
      await m.unmount();
    }
    expect(onTab).toHaveBeenCalledWith('bills');
    expect(onTab).toHaveBeenCalledWith('income');
  });

  it('RecentRow renders and opens; hidden; no version', async () => {
    const row = {
      id: 'e1',
      currentVersion: {
        amount: '1200',
        expense_date: '2026-12-01',
        description: 'Groceries',
        category: 'groceries',
      },
    } as never;
    const m = await mount(<RecentRow row={row} data={base()} last={false} />);
    expect(m.text()).toContain('Groceries');
    expect(m.text()).toContain('−');
    await m.press(/Groceries/);
    expect(h.push).toHaveBeenCalledWith('/group/g1/expense/e1');
    await m.unmount();
    const m2 = await mount(
      <RecentRow row={row} data={base({ hidden: true, fmt: () => '•••' })} last />,
    );
    expect(m2.text()).not.toContain('−');
    await m2.unmount();
    const m3 = await mount(
      <RecentRow row={{ id: 'x', currentVersion: null } as never} data={base()} last />,
    );
    expect(m3.text()).toBe('');
    await m3.unmount();
  });
});
