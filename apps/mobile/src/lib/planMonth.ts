/**
 * The Plan screens' month maths, pure: what the recurring rules say will move in one month, split
 * for the donut, the Upcoming | All toggle and the foldable sections.
 */
import {
  occurrences,
  type OccurrenceStatus,
  type PersonalRecurring,
  type PersonalTxn,
} from '@waves/core';

import { periodOf, type Period } from '@/lib/period';

/** The month the three Plan tabs share for the session (tabs swap by route, so state would reset). */
export const planMonthMemory: { from: string | null } = { from: null };

export const rememberPlanMonth = (p: Pick<Period, 'from'>): void => {
  planMonthMemory.from = p.from;
};

export const planMonthOf = (today: string): Period =>
  periodOf('month', planMonthMemory.from ?? today, 0);

export interface PlanItem {
  readonly rule: PersonalRecurring;
  /** The day the money is due, YYYY-MM-DD. */
  readonly date: string;
  readonly status: OccurrenceStatus;
  /** What actually moved when paid, else what the rule expects. */
  readonly amount: bigint;
  readonly income: boolean;
}

const dayDiff = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 864e5);

/** Every occurrence of the live rules inside the month, by date. Paused rules plan nothing. */
export function monthPlan(
  rules: readonly PersonalRecurring[],
  txns: readonly PersonalTxn[],
  month: Pick<Period, 'from' | 'to'>,
  today: string,
): PlanItem[] {
  const out: PlanItem[] = [];
  for (const rule of rules) {
    if (!rule.active) continue;
    for (const o of occurrences(rule, txns, month, today)) {
      out.push({
        rule,
        date: o.dueDate,
        status: o.status,
        amount: o.actual ?? o.expected,
        income: rule.txnKind === 'income',
      });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.rule.id.localeCompare(b.rule.id));
}

/** Money in, money out, and what is left of the month's plan. */
export function planTotals(items: readonly PlanItem[]): {
  inTotal: bigint;
  outTotal: bigint;
  left: bigint;
} {
  let inTotal = 0n;
  let outTotal = 0n;
  for (const i of items)
    if (i.income) inTotal += i.amount;
    else outTotal += i.amount;
  return { inTotal, outTotal, left: inTotal - outTotal };
}

export const sumOf = (items: readonly PlanItem[]): bigint =>
  items.reduce((s, i) => s + i.amount, 0n);

/** One sum per currency, never across them: the default currency first, the rest by code. */
export function sumsByCurrency(
  items: readonly PlanItem[],
  dc: string,
): { currency: string; amount: bigint }[] {
  return [...new Set(items.map((i) => i.rule.currency as string))]
    .sort((a, b) => (a === dc ? -1 : b === dc ? 1 : a.localeCompare(b)))
    .map((currency) => ({
      currency,
      amount: sumOf(items.filter((i) => i.rule.currency === currency)),
    }));
}

export interface DonutSlice {
  /** Stored category; null for Other (the tail) or an uncategorised rule. */
  readonly category: string | null;
  readonly other: boolean;
  readonly amount: bigint;
  /** Whole percent of the going-out total; the slices add to 100. */
  readonly percent: number;
}

/** Money out by category: the biggest `top` and the rest as one Other slice. */
export function donutSlices(out: readonly PlanItem[], top = 4): DonutSlice[] {
  const by = new Map<string | null, bigint>();
  let total = 0n;
  for (const i of out) {
    const key = i.rule.category ?? null;
    by.set(key, (by.get(key) ?? 0n) + i.amount);
    total += i.amount;
  }
  if (total <= 0n) return [];
  const sorted = [...by].sort((a, b) =>
    b[1] === a[1] ? String(a[0]).localeCompare(String(b[0])) : b[1] > a[1] ? 1 : -1,
  );
  const head = sorted.slice(0, top);
  const tail = sorted.slice(top).reduce((s, [, v]) => s + v, 0n);
  const rows = [
    ...head.map(([category, amount]) => ({ category, other: false, amount })),
    ...(tail > 0n ? [{ category: null, other: true, amount: tail }] : []),
  ];
  // Largest-remainder, so 33.3 x 3 reads 34 / 33 / 33 and never 99.
  const raw = rows.map((r) => Number((r.amount * 10_000n) / total) / 100);
  const floors = raw.map(Math.floor);
  let spare = 100 - floors.reduce((s, n) => s + n, 0);
  const order = raw.map((v, i) => [v - floors[i]!, i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (spare <= 0) break;
    floors[i]! += 1;
    spare -= 1;
  }
  return rows.map((r, i) => ({ ...r, percent: floors[i]! }));
}

/** Still due (by date) and already paid, for the Upcoming list. */
export function splitUpcoming(items: readonly PlanItem[]): { due: PlanItem[]; paid: PlanItem[] } {
  return {
    due: items.filter((i) => i.status !== 'received'),
    paid: items.filter((i) => i.status === 'received'),
  };
}

/** Whole days an unpaid item is past due on `today`; 0 when on time. */
export const daysLate = (item: PlanItem, today: string): number =>
  item.status === 'received' ? 0 : Math.max(0, dayDiff(item.date, today));

/** A long section shows the first `limit` rows until opened. */
export function foldRows<T>(
  rows: readonly T[],
  showAll: boolean,
  limit = 6,
): { shown: T[]; hidden: number } {
  if (showAll || rows.length <= limit) return { shown: [...rows], hidden: 0 };
  return { shown: rows.slice(0, limit), hidden: rows.length - limit };
}
