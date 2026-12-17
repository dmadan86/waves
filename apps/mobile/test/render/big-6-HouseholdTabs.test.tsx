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
  spent: 0n,
  income: 0n,
  limit: null,
  recent: [],
  perDay: 0n,
  billsMonthly: 0n,
  onMarkPaid: async () => {},
  onTab: () => {},
  onLedger: () => {},
};

describe('Household tabs', () => {
  it('offers the empty budget path when no limit is set', () => {
    const out = text(<BudgetCard data={data} />);
    expect(out).toContain('Set a monthly budget');
  });
});
