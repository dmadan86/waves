/** Goals as plain data: the shared record's shape, their order and how far along one is. */

import type { Goal } from '@waves/core';

import { parseGoal } from '@/lib/forecast/store';

/** The shared record: money as decimal strings, as every other record carries it. */
export function encodeGoal(goal: Goal): Record<string, unknown> {
  return {
    name: goal.name,
    currency: goal.currency,
    target: goal.target.toString(),
    saved: goal.saved.toString(),
    dueDate: goal.dueDate,
    startFrom: goal.startFrom ?? null,
    priority: goal.priority ?? null,
    icon: goal.icon ?? null,
  };
}

/** Null for a record this build cannot read, which is then left out rather than shown wrong. */
export function decodeGoal(id: string, data: Record<string, unknown>): Goal | null {
  return parseGoal({
    ...data,
    id,
    startFrom: data.startFrom ?? null,
    priority: data.priority ?? null,
    icon: typeof data.icon === 'string' ? data.icon : undefined,
  });
}

export function goalsByDate(goals: readonly Goal[]): readonly Goal[] {
  return [...goals].sort(
    (a, b) => a.dueDate.localeCompare(b.dueDate) || a.name.localeCompare(b.name),
  );
}

/** 0 to 1, in whole thousandths so no money passes through a float. */
export function goalRatio(goal: Pick<Goal, 'saved' | 'target'>): number {
  if (goal.target <= 0n) return 0;
  const thousandths = (goal.saved * 1000n) / goal.target;
  return Number(thousandths > 1000n ? 1000n : thousandths < 0n ? 0n : thousandths) / 1000;
}
