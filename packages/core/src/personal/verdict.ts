/**
 * "Am I OK this month, and what should I do?" — the maths behind Personal Home's top card.
 * Pure and deterministic: today comes in as YYYY-MM-DD, money is bigint minor units in ONE
 * currency (anything else is ignored, like every other personal total; nothing is converted).
 *
 * SPENDING = everyday personal entries (the same filter as Home's Spent) minus refunds, PLUS the
 * person's own share of group expenses. The caller hands in `shares` already reduced to "my share
 * of one live expense" with company groups, deleted expenses and synced-loan expenses left out;
 * settlements never appear (they are transfers, not spending).
 *
 * COVERAGE guards the verdict: with a thin month the figures would be confidently wrong, so the
 * card shows only what is known and asks to upload a statement or add an expense. Low when there is no earlier month
 * with data, fewer than {@link MIN_ENTRIES} entries, or under {@link MIN_PACE_PERCENT}% of the
 * usual month (median of the last three months with data) prorated to today.
 */

import type { CurrencyCode } from '../money/currency';
import {
  dayDelta,
  monthKey,
  monthOutlook,
  monthRange,
  monthlySpendEntries,
  recentMonths,
} from './compute';
import { IncomeSourceId } from './sources';
import type { PersonalBudget, PersonalRecurring, PersonalTxn } from './types';

export const MIN_ENTRIES = 5;
export const MIN_PACE_PERCENT = 40n;
/** A category must run this far (percent) over its usual before it is worth a nudge. */
const NUDGE_OVER_PERCENT = 25n;

/** My share of one live group expense, in the expense's own currency. */
export interface GroupShare {
  readonly id: string;
  readonly groupId: string;
  readonly groupName: string;
  /** YYYY-MM-DD. */
  readonly date: string;
  readonly currency: CurrencyCode;
  readonly share: bigint;
  readonly category: string | null;
}

export type VerdictStatus = 'onTrack' | 'heading' | 'over' | 'noIncome' | 'low';
export type LowReason = 'noHistory' | 'fewEntries' | 'thin';

export interface VerdictNudge {
  readonly kind: 'over' | 'lighter';
  /** over: the category; lighter: null. */
  readonly category: string | null;
  /** over: how far above usual; lighter: how much more could go to something you enjoy. */
  readonly amount: bigint;
  /** over: the category's typical single expense, and how many of them close the gap. */
  readonly typical: bigint;
  readonly skip: number;
  /** over: skipping them would end the month positive; null without income. */
  readonly fixes: boolean | null;
}

export interface VerdictInput {
  readonly today: string;
  readonly currency: CurrencyCode;
  readonly txns: readonly PersonalTxn[];
  readonly shares: readonly GroupShare[];
  /** Income expected this month (received + still expected); 0 = not set. */
  readonly income: bigint;
  /** Bills and other recurring spending still to leave this month. */
  readonly billsDue: bigint;
  readonly budgets: readonly PersonalBudget[];
  /** Android SMS reading is possible on this phone and switched off. */
  readonly smsOffer: boolean;
}

export interface MonthVerdict {
  readonly status: VerdictStatus;
  readonly spent: bigint;
  readonly personalSpent: bigint;
  readonly sharesSpent: bigint;
  /** Biggest group shares first. */
  readonly groups: readonly { groupId: string; groupName: string; share: bigint }[];
  readonly entries: number;
  readonly usual: bigint | null;
  readonly lowReason: LowReason | null;
  /** Low coverage on Android with SMS reading available and off: offer "Or read spending from SMS". */
  readonly smsLink: boolean;
  /** Safe to spend today, clamped at 0; null unless income is set at good coverage. */
  readonly safeToday: bigint | null;
  /** Income − bills still due − spent so far; negative once the month is already overdrawn. */
  readonly left: bigint | null;
  /** End of month: income − bills still due − projected spending. Null without income. */
  readonly projection: bigint | null;
  /** What the pace bar is measured against (income − bills, or the usual month). */
  readonly pool: bigint | null;
  /** The even-pace spend for the end of today. */
  readonly paceLine: bigint | null;
  readonly dayOfMonth: number;
  readonly daysInMonth: number;
  /** YYYY-MM-DD, the month's last day. */
  readonly monthEnd: string;
  readonly nudge: VerdictNudge | null;
}

export function medianMinor(values: readonly bigint[]): bigint {
  if (values.length === 0) return 0n;
  const s = [...values].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const mid = s.length >> 1;
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2n;
}

const sum = (v: readonly bigint[]): bigint => v.reduce((a, b) => a + b, 0n);

/** Refunds received in a month up to a day: they give spending back. */
function refundsIn(
  txns: readonly PersonalTxn[],
  month: string,
  currency: CurrencyCode,
  upTo: string,
): bigint {
  let total = 0n;
  for (const t of txns) {
    if (
      t.kind === 'income' &&
      t.category === IncomeSourceId.Refund &&
      t.currency === currency &&
      monthKey(t.date) === month &&
      t.date <= upTo
    ) {
      total += t.amount;
    }
  }
  return total;
}

/** Income (received + still expected, refunds excluded) and bills still to leave, from the ledger. */
export function ledgerIncomeAndBills(
  txns: readonly PersonalTxn[],
  recurrings: readonly PersonalRecurring[],
  today: string,
  currency: CurrencyCode,
): { income: bigint; billsDue: bigint } {
  const month = monthKey(today);
  const o = monthOutlook(txns, recurrings, month, currency, today);
  const income = o.income + o.expectedIncome - refundsIn(txns, month, currency, '9999-12-31');
  return { income: income > 0n ? income : 0n, billsDue: o.expectedExpense };
}

interface Lines {
  /** category → amounts of each expense (a share counts as one expense). */
  readonly byCategory: Map<string | null, bigint[]>;
  readonly personal: bigint;
  readonly shared: bigint;
  readonly count: number;
}

/** Everything spent in `month` on or before `upTo`. */
function collect(
  input: Pick<VerdictInput, 'txns' | 'shares' | 'currency'>,
  month: string,
  upTo: string,
): Lines {
  const byCategory = new Map<string | null, bigint[]>();
  const push = (category: string | null, amount: bigint): void => {
    const list = byCategory.get(category) ?? [];
    list.push(amount);
    byCategory.set(category, list);
  };
  let personal = 0n;
  let shared = 0n;
  let count = 0;
  for (const t of monthlySpendEntries(input.txns, month, input.currency)) {
    if (t.date > upTo) continue;
    personal += t.amount;
    count += 1;
    push(t.category, t.amount);
  }
  personal -= refundsIn(input.txns, month, input.currency, upTo);
  for (const s of input.shares) {
    if (s.currency !== input.currency || s.share <= 0n) continue;
    if (monthKey(s.date) !== month || s.date > upTo) continue;
    shared += s.share;
    count += 1;
    push(s.category, s.share);
  }
  // A refund can never take the month below nothing.
  if (personal + shared < 0n) personal = -shared;
  return { byCategory, personal, shared, count };
}

const dayIn = (month: string, day: number): string => {
  const last = Number(monthRange(month)!.to.slice(8, 10));
  return `${month}-${String(Math.min(day, last)).padStart(2, '0')}`;
};

export function monthVerdict(input: VerdictInput): MonthVerdict {
  const { today, currency, income, billsDue } = input;
  const month = monthKey(today);
  const range = monthRange(month)!;
  const daysInMonth = Number(range.to.slice(8, 10));
  const dayOfMonth = Number(today.slice(8, 10));
  const daysLeft = dayDelta(today, range.to) + 1;
  const now = collect(input, month, today);
  const spent = now.personal + now.shared;

  const groups = new Map<string, { groupId: string; groupName: string; share: bigint }>();
  for (const s of input.shares) {
    if (s.currency !== currency || s.share <= 0n || monthKey(s.date) !== month || s.date > today) {
      continue;
    }
    const g = groups.get(s.groupId) ?? { groupId: s.groupId, groupName: s.groupName, share: 0n };
    groups.set(s.groupId, { ...g, share: g.share + s.share });
  }

  // The usual month: the median of the three most recent earlier months (within a year) that
  // had any spending.
  const past = recentMonths(month, 13)
    .slice(0, 12)
    .map((m) => ({ m, lines: collect(input, m, `${m}-31`) }))
    .filter((p) => p.lines.personal + p.lines.shared > 0n)
    .slice(-3);
  const totals = past.map((p) => p.lines.personal + p.lines.shared);
  const usual = totals.length > 0 ? medianMinor(totals) : null;

  let lowReason: LowReason | null = null;
  if (usual === null) lowReason = 'noHistory';
  else if (now.count < MIN_ENTRIES) lowReason = 'fewEntries';
  else if (spent * 100n * BigInt(daysInMonth) < usual * MIN_PACE_PERCENT * BigInt(dayOfMonth)) {
    lowReason = 'thin';
  }

  const hasIncome = income > 0n;
  const base = {
    spent,
    personalSpent: now.personal,
    sharesSpent: now.shared,
    groups: [...groups.values()].sort((a, b) =>
      b.share > a.share ? 1 : b.share < a.share ? -1 : 0,
    ),
    entries: now.count,
    usual,
    dayOfMonth,
    daysInMonth,
    monthEnd: range.to,
  };

  if (lowReason) {
    return {
      ...base,
      status: 'low',
      lowReason,
      smsLink: input.smsOffer,
      safeToday: null,
      left: null,
      projection: null,
      pool: null,
      paceLine: null,
      nudge: null,
    };
  }

  const pool = hasIncome ? income - billsDue : usual!;
  const paceLine = pool > 0n ? (pool * BigInt(dayOfMonth)) / BigInt(daysInMonth) : 0n;
  let safeToday: bigint | null = null;
  let left: bigint | null = null;
  let projection: bigint | null = null;
  let status: VerdictStatus = 'noIncome';
  if (hasIncome) {
    left = income - billsDue - spent;
    safeToday = left > 0n ? left / BigInt(daysLeft) : 0n;
    projection = left - (spent * BigInt(daysLeft - 1)) / BigInt(dayOfMonth);
    status = left < 0n ? 'over' : projection < 0n ? 'heading' : 'onTrack';
  }

  return {
    ...base,
    status,
    lowReason: null,
    smsLink: false,
    safeToday,
    left,
    projection,
    pool,
    paceLine,
    nudge: pickNudge(input, now, past, today, projection, paceLine, spent, usual, daysInMonth),
  };
}

function pickNudge(
  input: VerdictInput,
  now: Lines,
  past: readonly { m: string; lines: Lines }[],
  today: string,
  projection: bigint | null,
  paceLine: bigint,
  spent: bigint,
  usual: bigint | null,
  daysInMonth: number,
): VerdictNudge | null {
  const day = Number(today.slice(8, 10));
  // The same slice of each earlier month: day 1 to today's day-of-month.
  const sameDay = past.map((p) => collect(input, p.m, dayIn(p.m, day)));
  let best: VerdictNudge | null = null;
  for (const [category, amounts] of now.byCategory) {
    if (category === null) continue;
    const total = sum(amounts);
    const budget = input.budgets.find(
      (b) => b.category === category && b.currency === input.currency,
    );
    const usual = budget
      ? budget.limit
      : medianMinor(sameDay.map((l) => sum(l.byCategory.get(category) ?? [])));
    const over = total - usual;
    if (usual <= 0n || over <= 0n || over * 100n < usual * NUDGE_OVER_PERCENT) continue;
    if (best && over <= best.amount) continue;
    const typical = medianMinor([
      ...amounts,
      ...past.flatMap((p) => p.lines.byCategory.get(category) ?? []),
    ]);
    const need = typical > 0n ? Number((over + typical - 1n) / typical) : 1;
    const skip = Math.min(Math.max(need, 1), amounts.length);
    best = {
      kind: 'over',
      category,
      amount: over,
      typical,
      skip,
      fixes: projection === null ? null : projection + BigInt(skip) * typical >= 0n,
    };
  }
  if (best) return best;
  const slack = paceLine - spent;
  // Lighter than the usual month's pace too, not just than the income-based line.
  const usualPace = usual === null ? null : (usual * BigInt(day)) / BigInt(daysInMonth);
  if (
    projection !== null &&
    projection > 0n &&
    slack > 0n &&
    (usualPace === null || spent <= usualPace)
  ) {
    return {
      kind: 'lighter',
      category: null,
      amount: slack < projection ? slack : projection,
      typical: 0n,
      skip: 0,
      fixes: null,
    };
  }
  return null;
}

/** One group as the phone's mirror holds it, reduced to what "my share" needs. */
export interface ShareGroup {
  readonly id: string;
  readonly name: string;
  /** 'company' groups are work money and never count. */
  readonly type: string | null;
  /** The member ids that are me in this group (normally one). */
  readonly myMemberIds: readonly string[];
  readonly expenses: readonly {
    readonly id: string;
    readonly deleted: boolean;
    readonly date: string;
    readonly currency: CurrencyCode;
    readonly category: string | null;
    readonly shares: readonly { readonly memberId: string; readonly amount: string }[];
  }[];
  /** Accepted so a caller can pass a group whole; never read: a settlement is a transfer. */
  readonly settlements?: readonly unknown[];
}

/**
 * My share of each live expense, once per expense (a person with two member ids in a group still
 * gets one row). Company groups, deleted expenses and `skipExpenseIds` (the expenses a synced
 * loan books, see `syncedExpenseIds`) are left out. Settlements are never read.
 */
export function myGroupShares(
  groups: readonly ShareGroup[],
  skipExpenseIds: ReadonlySet<string> = new Set(),
): GroupShare[] {
  const out: GroupShare[] = [];
  for (const g of groups) {
    if (g.type === 'company' || g.myMemberIds.length === 0) continue;
    const mine = new Set(g.myMemberIds);
    for (const e of g.expenses) {
      if (e.deleted || skipExpenseIds.has(e.id)) continue;
      let share = 0n;
      for (const s of e.shares) {
        if (!mine.has(s.memberId)) continue;
        try {
          share += BigInt(s.amount);
        } catch {
          // A malformed amount counts as nothing rather than failing the whole card.
        }
      }
      if (share <= 0n) continue;
      out.push({
        id: e.id,
        groupId: g.id,
        groupName: g.name,
        date: e.date.slice(0, 10),
        currency: e.currency,
        share,
        category: e.category,
      });
    }
  }
  return out;
}
