import { describe, expect, it, vi } from 'vitest';
import { HouseholdScreen } from '@/components/household/HouseholdScreen';
import { html } from './render';

vi.mock('@/components/wealth/parts', () => ({ useWealthMoney: () => () => '$1' }));
vi.mock('@/lib/amountsHidden', () => ({
  usePersonalAmountsHidden: () => ({ hidden: false, ready: true, toggle: () => {} }),
}));
vi.mock('@/lib/auth', () => ({ useViewerId: () => 'viewer-1' }));
vi.mock('@/lib/pullRefresh', () => ({
  usePullRefresh: () => ({ refreshing: false, onRefresh: () => {} }),
}));
vi.mock('@/lib/calmScreens', () => ({ useCalmScreens: () => false }));
vi.mock('@waves/ui', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@waves/ui')>()),
  useTabBarClearance: () => 0,
}));
vi.mock('@/data/hooks', () => ({
  memberLookup: () => new Map(),
  useGroupRealtime: () => {},
  useGroup: () => ({
    group: { data: { id: 'family-1', type: 'family', default_currency: 'USD' } },
    everyone: { data: [] },
    members: { data: [] },
    expenses: { rows: [] },
  }),
  useGroupBudget: () => ({ data: null }),
  useGroupLedger: () => ({
    transfers: [],
    myMemberId: null,
    myBalance: 0n,
    groupSettled: true,
    myCurrency: 'USD',
  }),
  useWriteExpense: () => ({ mutateAsync: async () => {} }),
}));
vi.mock('@/data/groupRecurring', () => ({
  useGroupRecurring: () => ({ rules: [] }),
  useMarkBillPaid: () => async () => {},
  occurrenceIds: async () => ({ expenseId: '' }),
}));
vi.mock('@/data/groupIncome', () => ({ useGroupIncome: () => ({ plans: [] }) }));
vi.mock('@/data/householdLedger', () => ({
  useHouseholdLedger: () => ({ txns: [], budgets: [] }),
}));
vi.mock('@/data/personal', () => ({
  todayIso: () => '2026-12-17',
  useGroupRecords: () => [],
  usePersonalLedger: () => ({ txns: [], recurrings: [] }),
}));
vi.mock('@/data/blocked', () => ({ useBlockedUsers: () => ({ blockedIds: [] }) }));
vi.mock('@/data/personalWealth', () => ({
  usePersonalWealth: () => ({ properties: [], tenancies: [] }),
}));
vi.mock('@/components/calm/useRentActions', () => ({ useRentActions: () => ({}) }));
vi.mock('@/lib/toast', () => ({ useToast: () => ({ show: () => {} }) }));
vi.mock('@/components/dashboard/DashboardScreen', () => ({
  DashboardScreen: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock('@/components/personal/PersonalToday', () => ({
  PersonalToday: () => null,
  CategorizeSheet: () => null,
  RentNeedRow: () => null,
  UncategorizedNeedRow: () => null,
}));
vi.mock('@/components/personal/PersonalHomeParts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/components/personal/PersonalHomeParts')>()),
  PrivacyPill: () => null,
  MonthPill: () => null,
}));

describe('HouseholdScreen', () => {
  it('is a valid screen component for the household route', () => {
    expect(typeof HouseholdScreen).toBe('function');
    expect(html(<HouseholdScreen groupId="family-1" />)).toContain('<');
  });
});
