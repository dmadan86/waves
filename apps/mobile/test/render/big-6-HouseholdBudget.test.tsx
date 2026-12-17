import { describe, expect, it } from 'vitest';
import { BudgetCard, type HouseholdData } from '@/components/household/HouseholdTabs';
import { text } from './render';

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
  spent: 2500n,
  income: 5000n,
  limit: 10000n,
  recent: [],
  perDay: 250n,
  billsMonthly: 1000n,
  onMarkPaid: async () => {},
  onTab: () => {},
  onLedger: () => {},
};

describe('Household budget card', () => {
  it('shows the current spending amount when a limit is configured', () => {
    expect(text(<BudgetCard data={data} />)).toContain('$25');
  });
});
