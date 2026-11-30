import type { CurrencyCode, GroupRecurringRule, PersonalRecurring } from '@waves/core';

/** A household's active repeating bills in Personal's rule shape, so its recap reuses `weekRecap`. */
export function groupRulesAsRecurring(rules: readonly GroupRecurringRule[]): PersonalRecurring[] {
  return rules
    .filter((r) => r.status === 'active')
    .map((r) => ({
      id: r.id,
      txnKind: 'expense',
      amount: r.amount,
      currency: r.currency as CurrencyCode,
      category: r.category,
      note: r.description,
      cadence: r.cadence,
      interval: r.interval,
      secondDay: r.secondDay,
      anchorDate: r.anchorDate,
      nextDate: r.nextDate,
      endDate: r.endDate,
      autoPost: false,
      active: true,
    }));
}
