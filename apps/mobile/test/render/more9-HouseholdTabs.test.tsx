import { describe, expect, it, vi } from 'vitest';
import {
  BudgetCard,
  BillsTab,
  UpcomingTab,
  IncomeTab,
  PlanningTab,
  RecentRow,
  type HouseholdData,
} from '@/components/household/HouseholdTabs';
import { text } from './render';
vi.mock('@/data/groupRecurring', () => ({
  useUpdateGroupRecurring: () => ({ mutateAsync: async () => {} }),
}));
vi.mock('@/lib/dialog', () => ({ useDialog: () => ({ confirm: async () => true }) }));
vi.mock('@/lib/auth', () => ({
  useAuth: () => ({ profile: { id: 'm1' }, session: null, isGuest: false }),
  useViewerId: () => 'm1',
}));
vi.mock('@/lib/viewerIdentity', () => ({ useViewerIdentity: () => ({ avatarUrl: null }) }));

const data: HouseholdData = {
  groupId: 'g1',
  currency: 'USD',
  hidden: false,
  fmt: (n) => `$${Number(n) / 100}`,
  nameOf: () => 'Asha',
  isGhostMember: () => false,
  rules: [],
  plans: [],
  upcoming: [],
  spent: 12300n,
  income: 80000n,
  limit: 50000n,
  recent: [],
  perDay: 1000n,
  billsMonthly: 9000n,
  onMarkPaid: async () => {},
  onTab: () => {},
  onLedger: () => {},
};
const populated = {
  ...data,
  rules: [
    {
      id: 'r1',
      groupId: 'g1',
      createdBy: 'm1',
      description: 'Internet bill',
      category: 'utilities',
      currency: 'USD',
      amount: 7000n,
      cadence: 'monthly',
      interval: 1,
      secondDay: null,
      anchorDate: '2026-12-01',
      splitParams: { kind: 'equal', among: [] },
      participants: [],
      payers: {},
      notes: null,
      nextDate: '2026-12-20',
      endDate: null,
      status: 'active',
      lastGeneratedOn: null,
    },
  ] as never,
  plans: [
    {
      id: 'p1',
      groupId: 'g1',
      memberId: 'm1',
      label: 'Salary',
      kind: 'salary',
      amount: 80000n,
      currency: 'USD',
      dayOfMonth: 1,
      active: true,
    },
  ] as never,
};
describe('HouseholdTabs populated branches', () => {
  it('shows budget progress and all empty tab states', () => {
    expect(text(<BudgetCard data={data} />)).toContain('$123');
    expect(text(<BillsTab data={data} />).toLowerCase()).toMatch(/bill|upcoming|add/);
    expect(text(<UpcomingTab data={data} />).toLowerCase()).toMatch(/upcoming|nothing|plan/);
    expect(text(<IncomeTab data={data} />).toLowerCase()).toMatch(/income|source|add/);
    expect(text(<PlanningTab data={data} cardless />)).toMatch(/Bills|Income|Upcoming/i);
    expect(text(<BillsTab data={populated} />)).toContain('Internet bill');
    expect(text(<IncomeTab data={populated} />)).toContain('Salary');
  });
  it('renders a recent transaction row', () => {
    const out = text(
      <RecentRow
        row={
          {
            id: 'e1',
            currentVersion: {
              description: 'Market',
              amount: '2500',
              category: null,
              expense_date: '2026-12-17',
            },
          } as never
        }
        data={data}
        last
      />,
    );
    expect(out).toContain('Market');
  });
});
