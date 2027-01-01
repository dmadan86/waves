/** What the Home card says about the payments that already repeat. Pure, so it is tested as data. */

import {
  recurringDisplayStatus,
  type GroupRecurringRule,
  type PersonalRecurring,
} from '@waves/core';

export interface RepeatingPayment {
  readonly id: string;
  readonly name: string | null;
  readonly category: string | null;
  readonly nextDate: string;
}

const soonestFirst = (a: RepeatingPayment, b: RepeatingPayment): number =>
  a.nextDate.localeCompare(b.nextDate) || a.id.localeCompare(b.id);

/** Personal's active bills, soonest first. Income that repeats is not a payment. */
export function personalPayments(rules: readonly PersonalRecurring[]): readonly RepeatingPayment[] {
  return rules
    .filter((r) => r.active && r.txnKind === 'expense' && !(r.endDate && r.nextDate > r.endDate))
    .map((r) => ({
      id: r.id,
      name: r.note?.trim() || null,
      category: r.category,
      nextDate: r.nextDate,
    }))
    .sort(soonestFirst);
}

/** Whether Personal has any repeating bill to look at, paused and finished ones included. */
export const hasPersonalPayments = (rules: readonly PersonalRecurring[]): boolean =>
  rules.some((r) => r.txnKind === 'expense');

/** A shared space's active bills, soonest first. */
export function spacePayments(rules: readonly GroupRecurringRule[]): readonly RepeatingPayment[] {
  return rules
    .filter((r) => recurringDisplayStatus(r) === 'active')
    .map((r) => ({
      id: r.id,
      name: r.description.trim() || null,
      category: r.category,
      nextDate: r.nextDate,
    }))
    .sort(soonestFirst);
}
