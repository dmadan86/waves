/**
 * What the money does without any new decision: bills that are due on a date
 * (recurring rules, kids' fees) and the everyday spend per category.
 */
import type { CurrencyCode } from '../money/currency';
import { dayDelta, occurrences } from '../personal/compute';
import type { PersonalChild } from '../personal/children';
import { loanPaidCount, loanScheduleWithEvents, loanTermsOf, myShare } from '../personal/loanTerms';
import { addPlanDays } from '../personal/plan';
import type { PersonalLoan, PersonalRecurring, PersonalTxn } from '../personal/types';
import { median, percentile25, sumOf, trimmedMean } from './stats';
import type { Baseline, FixedCost, Goal, VariableLine } from './types';

/** Categories a trim must not touch. Everything else is discretionary. */
export const ESSENTIAL_CATEGORIES: readonly string[] = ['groceries', 'health', 'home'];

/** A kid's item whose SavePlan covers its terms: those terms are a goal, not a bill. */
const planCovers = (item: PersonalChild['items'][number], termId: string): boolean =>
  item.plan !== null && (item.plan.termId === null || item.plan.termId === termId);

/**
 * Expense rules still to leave in [today, today + days) plus unpaid kid terms
 * not covered by a save plan (those are goals; see `goalsFromChildren`).
 * An unpaid rule period or term already due is dated today.
 */
export function fixedCosts(
  recurrings: readonly PersonalRecurring[],
  children: readonly PersonalChild[],
  txns: readonly PersonalTxn[],
  today: string,
  days: number,
  currency: CurrencyCode,
  /** Goal ids that are planned; a kid's plan outside this set no longer covers its term. */
  plannedGoalIds?: ReadonlySet<string>,
  /** Bank loans: their unpaid instalments leave on their due dates (overdue ones today). */
  loans: readonly PersonalLoan[] = [],
): FixedCost[] {
  const end = addPlanDays(today, days - 1);
  const out: FixedCost[] = [];
  for (const rule of recurrings) {
    if (!rule.active || rule.txnKind !== 'expense' || rule.currency !== currency) continue;
    const range = { from: addPlanDays(today, -31), to: end };
    for (const o of occurrences(rule, txns, range, today)) {
      if (o.status === 'received') {
        // Paid today: the opening cash is start-of-day, so the payment still leaves today.
        if (o.txn?.date === today) {
          out.push({
            id: `${rule.id}:${o.dueDate}`,
            label: rule.note ?? rule.category ?? 'Bill',
            date: today,
            amount: o.txn.amount,
            source: 'recurring',
            category: rule.category,
          });
        }
        continue;
      }
      if (o.status === 'missed') continue;
      out.push({
        id: `${rule.id}:${o.dueDate}`,
        label: rule.note ?? rule.category ?? 'Bill',
        date: o.dueDate < today ? today : o.dueDate,
        amount: o.expected,
        source: 'recurring',
        category: rule.category,
      });
    }
  }
  for (const loan of loans) {
    const terms = loanTermsOf(loan);
    if (!terms || loan.direction !== 'borrowed' || loan.status !== 'active') continue;
    if (loan.currency !== currency) continue;
    const rows = loanScheduleWithEvents(loan.principal, terms, loan.events ?? []).slice(
      loanPaidCount(loan.id, txns),
    );
    for (const row of rows) {
      if (row.date > end) break;
      out.push({
        id: `loan:${loan.id}:${row.n}`,
        label: loan.counterpart,
        date: row.date < today ? today : row.date,
        // Only my share of a co-borrowed loan leaves my account.
        amount: myShare(row.payment, loan.coBorrower?.sharePct ?? 0),
        source: 'loan',
        category: null,
      });
    }
  }
  for (const child of children) {
    if (child.currency !== currency) continue;
    for (const item of child.items) {
      for (const term of item.terms) {
        if (term.paidOn !== null || term.amount === null) continue;
        if (
          planCovers(item, term.id) &&
          (!plannedGoalIds || plannedGoalIds.has(`child:${child.id}:${item.id}`))
        )
          continue;
        if (term.dueDate > end) continue;
        out.push({
          id: `child:${child.id}:${item.id}:${term.id}`,
          label: `${child.name} ${item.name}`,
          date: term.dueDate < today ? today : term.dueDate,
          amount: term.amount,
          source: 'child',
          category: null,
        });
      }
    }
  }
  return out.sort((a, b) =>
    a.date === b.date ? (a.id < b.id ? -1 : 1) : a.date < b.date ? -1 : 1,
  );
}

/** A kid's SavePlan as a goal (read-only mirror: nothing is copied or stored). */
export function goalsFromChildren(
  children: readonly PersonalChild[],
  currency: CurrencyCode,
): Goal[] {
  const out: Goal[] = [];
  for (const child of children) {
    if (child.currency !== currency) continue;
    for (const item of child.items) {
      const plan = item.plan;
      if (!plan) continue;
      out.push({
        id: `child:${child.id}:${item.id}`,
        name: `${child.name} ${item.name}`,
        currency,
        target: plan.target,
        dueDate: plan.dueDate,
        saved: sumOf(plan.setAside.map((s) => s.amount)),
        startFrom: plan.startFrom,
        priority: null,
      });
    }
  }
  return out;
}

/** Whether a txn is everyday spending (not a bill, loan, investment or kid fee). */
export const isEveryday = (t: PersonalTxn, currency: CurrencyCode): boolean =>
  t.kind === 'expense' &&
  t.currency === currency &&
  t.recurringId === null &&
  t.loanId === null &&
  !t.investmentId &&
  !t.childId;

/**
 * Everyday spend per category over the last `lookbackWeeks` full weeks before
 * today. One-offs (an entry over 3x its category's median, with 3+ entries)
 * leave the series. Weekly figure = trimmed mean (6+ weeks) or median.
 */
export function variableBaseline(
  txns: readonly PersonalTxn[],
  today: string,
  currency: CurrencyCode,
  lookbackWeeks = 8,
): Baseline {
  const from = addPlanDays(today, -7 * lookbackWeeks);
  const yesterday = addPlanDays(today, -1);
  const inWindow = txns.filter(
    (t) => isEveryday(t, currency) && t.date >= from && t.date <= yesterday,
  );
  const weekOf = (date: string): number => Math.floor(dayDelta(from, date) / 7);
  const firstWeek = inWindow.reduce((m, t) => Math.min(m, weekOf(t.date)), lookbackWeeks - 1);
  const weeks = lookbackWeeks - firstWeek;
  const weeksWithData = new Set(inWindow.map((t) => weekOf(t.date))).size;

  const byCat = new Map<string, PersonalTxn[]>();
  for (const t of inWindow) {
    const key = t.category ?? '';
    byCat.set(key, [...(byCat.get(key) ?? []), t]);
  }
  const lines: VariableLine[] = [];
  for (const [key, list] of [...byCat].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const typical = median(list.map((t) => t.amount));
    const kept = list.length >= 3 ? list.filter((t) => t.amount <= typical * 3n) : list;
    const series: bigint[] = Array.from({ length: weeks }, () => 0n);
    for (const t of kept) series[weekOf(t.date) - firstWeek]! += t.amount;
    lines.push({
      category: key === '' ? null : key,
      weekly: series.length >= 6 ? trimmedMean(series) : median(series),
      floorWeekly: percentile25(series),
      essential: ESSENTIAL_CATEGORIES.includes(key),
    });
  }
  return {
    lines,
    variablePerDay: sumOf(lines.map((l) => l.weekly)) / 7n,
    weeksWithData,
    lookbackWeeks,
  };
}
