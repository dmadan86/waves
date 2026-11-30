import { weekRecap, type GroupRecurringRule } from '@waves/core';
import { describe, expect, it } from 'vitest';

import { groupRulesAsRecurring } from '../src/lib/householdRecap';

const rule = (over: Partial<GroupRecurringRule>): GroupRecurringRule =>
  ({
    id: 'r1',
    groupId: 'g',
    description: 'Rent',
    category: 'rent',
    currency: 'INR',
    amount: 5000n,
    cadence: 'monthly',
    interval: 1,
    secondDay: null,
    anchorDate: '2026-12-05',
    nextDate: '2026-12-05',
    endDate: null,
    status: 'active',
    ...over,
  }) as GroupRecurringRule;

const recap = (rules: GroupRecurringRule[]) =>
  weekRecap(
    {
      txns: [],
      recurrings: groupRulesAsRecurring(rules),
      budgets: [],
      currency: 'INR',
      today: '2026-11-30',
    },
    '2026-11-23',
  );

describe('household recap next bill', () => {
  it('picks the soonest active bill', () => {
    const r = recap([rule({}), rule({ id: 'r2', description: 'Wifi', nextDate: '2026-12-02' })]);
    expect(r.nextBill?.rule.note).toBe('Wifi');
  });
  it('ignores paused rules and returns none when empty', () => {
    expect(recap([rule({ status: 'paused' })]).nextBill).toBeNull();
    expect(recap([]).nextBill).toBeNull();
  });
});
