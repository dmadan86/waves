/**
 * Pure rules for Kids: what is due, save-up arithmetic, the reminder schedule, and the report
 * figures. No React, so every rule here is unit-tested (test/kidsPlan.test.ts).
 *
 * Money in one currency at a time: a figure is for the currency asked for, and anything in another
 * currency is left out of it (screens name those separately), never converted.
 */

import {
  addPlanDays,
  isCurrencyCode,
  monthKey,
  stepOccurrence,
  type ChildItem,
  type CurrencyCode,
  type ChildTerm,
  type PersonalChild,
  type PersonalTxn,
  type SaveCadence,
  type SavePlan,
} from '@waves/core';

import type { DueSource } from '@/lib/moneyCalendar';
import { REMIND_HOUR, type Region } from '@/lib/wealthPlan';

/** A record plus the space it lives in (absent = Personal). */
export type InSpace<T> = T & { readonly space?: string };

/** Kids spending files under Other in Reports (there is no education category); the tag keeps the detail. */
export const KIDS_CATEGORY = 'other';

/** Overdue terms stay visible this many days: past that the record is stale, not urgent. */
export const OVERDUE_GRACE_DAYS = 60;

const dayNumber = (iso: string): number => {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
};
export const daysUntil = (today: string, date: string): number =>
  dayNumber(date) - dayNumber(today);

/** The month a school year usually starts, as the default for a new child. Editable per child. */
export const defaultYearStart = (region: Region): number =>
  region === 'IN' ? 4 : region === 'AU' ? 1 : 9;

export const spaceQuery = (space?: string): string => (space ? `?space=${space}` : '');
export const childHref = (childId: string, space?: string): string =>
  `/kids/${childId}${spaceQuery(space)}`;

// ──────────────────────────────────────────────────────── currency ──

/** The phone's own last resort when nothing names a currency (see `deviceDefaultCurrency`). */
const LAST_RESORT_CURRENCY = 'USD' as CurrencyCode;

/**
 * The currency a child's money is shown and totalled in: its own, else the space's. A child's
 * currency reads back empty when the record has none (an older record, or one saved while the
 * space's was blank), and formatting a figure in an empty code throws, so this never returns one.
 */
export function kidCurrency(
  own: string | null | undefined,
  fallback: string | null | undefined,
): CurrencyCode {
  if (own && isCurrencyCode(own)) return own;
  if (fallback && isCurrencyCode(fallback)) return fallback;
  return LAST_RESORT_CURRENCY;
}

/** The child with its currency settled (see `kidCurrency`); the same object when it already was. */
export function withKidCurrency<T extends PersonalChild>(c: T, fallback: string): T {
  const currency = kidCurrency(c.currency, fallback);
  return currency === c.currency ? c : { ...c, currency };
}

/** The letter on a child's tile: the name's first character in capitals, '?' when there is none. */
export function kidInitial(name: string, locale?: string): string {
  const first = name.trim().codePointAt(0);
  if (first === undefined) return '?';
  const ch = String.fromCodePoint(first);
  try {
    return ch.toLocaleUpperCase(locale);
  } catch {
    // A locale tag the engine will not take is not a reason to lose the screen.
    return ch.toUpperCase();
  }
}

// ─────────────────────────────────────────────────────────── terms ──

export interface DueTerm {
  readonly key: string;
  readonly childId: string;
  readonly childName: string;
  readonly item: ChildItem;
  readonly term: ChildTerm;
  readonly date: string;
  readonly inDays: number;
  readonly currency: string;
}

const due = (c: PersonalChild, item: ChildItem, term: ChildTerm, today: string): DueTerm => ({
  key: `${c.id}:${item.id}:${term.id}`,
  childId: c.id,
  childName: c.name,
  item,
  term,
  date: term.dueDate,
  inDays: daysUntil(today, term.dueDate),
  currency: c.currency,
});

/** Every term still to pay, soonest first. */
export function unpaidTerms(children: readonly PersonalChild[], today: string): DueTerm[] {
  return children
    .flatMap((c) =>
      c.items.flatMap((i) => i.terms.filter((t) => !t.paidOn).map((t) => due(c, i, t, today))),
    )
    .sort((a, b) => a.inDays - b.inDays || a.key.localeCompare(b.key));
}

/** Unpaid terms inside their reminder window, or overdue within the grace period. */
export function dueSoon(children: readonly PersonalChild[], today: string): DueTerm[] {
  return unpaidTerms(children, today).filter(
    (d) => d.inDays <= d.item.remindDaysBefore && d.inDays >= -OVERDUE_GRACE_DAYS,
  );
}

/** The item's next unpaid term, and how many of its terms are paid. */
export function itemProgress(item: ChildItem): {
  next: ChildTerm | null;
  paid: number;
  total: number;
} {
  return {
    next: item.terms.find((t) => !t.paidOn) ?? null,
    paid: item.terms.filter((t) => t.paidOn).length,
    total: item.terms.length,
  };
}

/** Sum of the known amounts of an item's unpaid terms. */
export const unpaidTotal = (item: ChildItem): bigint =>
  item.terms.reduce((s, t) => (!t.paidOn && t.amount ? s + t.amount : s), 0n);

/** Mark one term paid (with the entry it recorded) or unpaid again. Pure; returns a new item. */
export function setTermPaid(
  item: ChildItem,
  termId: string,
  paid: { on: string; txnId: string } | null,
): ChildItem {
  return {
    ...item,
    terms: item.terms.map((t) =>
      t.id === termId ? { ...t, paidOn: paid?.on ?? null, txnId: paid?.txnId ?? null } : t,
    ),
  };
}

/** The note of a paid term: "School fee · Term 1 · Aarav". */
export const termNote = (itemName: string, termName: string | null, childName: string): string =>
  [itemName, termName, childName].filter(Boolean).join(' · ');

// ──────────────────────────────────────────────────────── save-up ──

const step = (cadence: SaveCadence, date: string, anchor: string): string =>
  cadence === 'weekly'
    ? addPlanDays(date, 7)
    : stepOccurrence(
        { cadence: 'monthly', interval: 1, secondDay: null, anchorDate: anchor },
        date,
      );

/** The days to put money aside: from `from`, every period, strictly before `due`. At most `max`. */
export function saveDates(
  cadence: SaveCadence,
  from: string,
  dueDate: string,
  max = 520,
): string[] {
  const out: string[] = [];
  let d = from;
  while (d < dueDate && out.length < max) {
    out.push(d);
    d = step(cadence, d, from);
  }
  return out;
}

export interface PlanStatus {
  readonly saved: bigint;
  readonly remaining: bigint;
  /** Occasions left to put money aside (at least 1 while anything remains). */
  readonly periodsLeft: number;
  /** What to set aside each period to reach the target on time, rounded up. */
  readonly perPeriod: bigint;
  readonly started: boolean;
  /** 0..1 of the target. */
  readonly progress: number;
  readonly done: boolean;
}

export function planStatus(plan: SavePlan, today: string): PlanStatus {
  const saved = plan.setAside.reduce((s, e) => s + e.amount, 0n);
  const remaining = plan.target > saved ? plan.target - saved : 0n;
  const started = today >= plan.startFrom;
  const from = started ? today : plan.startFrom;
  const periodsLeft =
    remaining > 0n ? Math.max(1, saveDates(plan.cadence, from, plan.dueDate).length) : 0;
  const n = BigInt(Math.max(1, periodsLeft));
  const perPeriod = remaining > 0n ? (remaining + n - 1n) / n : 0n;
  const progress = plan.target > 0n ? Math.min(1, Number((saved * 1000n) / plan.target) / 1000) : 0;
  return { saved, remaining, periodsLeft, perPeriod, started, progress, done: remaining === 0n };
}

/** "Start saving N months before": the start date, never before today, never after the due date. */
export function startBefore(dueDate: string, months: number, today: string): string {
  const [y, m, d] = dueDate.split('-').map(Number) as [number, number, number];
  const total = y * 12 + (m - 1) - months;
  const sy = Math.floor(total / 12);
  const sm = (total % 12) + 1;
  const last = new Date(Date.UTC(sy, sm, 0)).getUTCDate();
  const iso = `${sy}-${String(sm).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
  return iso < today ? (today < dueDate ? today : dueDate) : iso;
}

// ─────────────────────────────────────────────────────── reminders ──

export interface KidReminder {
  readonly id: string;
  readonly fireAt: number;
  readonly kind: 'due' | 'save';
  readonly childName: string;
  readonly itemName: string;
  readonly termName: string | null;
  readonly days: number;
  /** The term's amount (due) or this period's set-aside (save); null when unknown. */
  readonly amount: bigint | null;
  readonly currency: string;
  readonly url: string;
}

const at10 = (date: string): number => {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d, REMIND_HOUR, 0, 0, 0).getTime();
};

/** How many future save-up nudges one plan schedules at a time; the rest follow on later re-plans. */
export const NUDGES_PER_PLAN = 3;

/**
 * Local notifications: one per unpaid term, `remindDaysBefore` days ahead at 10:00, and the
 * save-up nudges (when saving starts, then every period until due) with that period's amount.
 * Only moments still in the future; soonest first, at most `limit`.
 */
export function planKidReminders(input: {
  children: readonly InSpace<PersonalChild>[];
  now: number;
  today: string;
  /** Display name of an item (a preset with no name of its own uses the app's word). */
  itemName: (item: ChildItem) => string;
  limit?: number;
}): KidReminder[] {
  const out: KidReminder[] = [];
  for (const c of input.children) {
    const url = `waves://kids/${c.id}${spaceQuery(c.space)}`;
    for (const item of c.items) {
      const itemName = input.itemName(item);
      for (const t of item.terms) {
        if (t.paidOn) continue;
        const fireAt = at10(addPlanDays(t.dueDate, -item.remindDaysBefore));
        if (fireAt > input.now)
          out.push({
            id: `kid:${c.space ?? ''}:${c.id}:${item.id}:${t.id}:${t.dueDate}`,
            fireAt,
            kind: 'due',
            childName: c.name,
            itemName,
            termName: t.name,
            days: item.remindDaysBefore,
            amount: t.amount,
            currency: c.currency,
            url,
          });
      }
      const plan = item.plan;
      if (!plan || !plan.nudge) continue;
      const status = planStatus(plan, input.today);
      if (status.done) continue;
      const from = plan.startFrom > input.today ? plan.startFrom : input.today;
      let n = 0;
      for (const d of saveDates(plan.cadence, from, plan.dueDate)) {
        const fireAt = at10(d);
        if (fireAt <= input.now) continue;
        out.push({
          id: `kidsave:${c.space ?? ''}:${c.id}:${item.id}:${d}`,
          fireAt,
          kind: 'save',
          childName: c.name,
          itemName,
          termName: null,
          days: daysUntil(d, plan.dueDate),
          amount: status.perPeriod,
          currency: c.currency,
          url,
        });
        if (++n >= NUDGES_PER_PLAN) break;
      }
    }
  }
  return out.sort((a, b) => a.fireAt - b.fireAt).slice(0, input.limit ?? 20);
}

// ──────────────────────────────────────────────────────── calendar ──

/** Unpaid terms as one-off due items for the Money calendar and big bills, with their amounts. */
export function kidSources(
  children: readonly PersonalChild[],
  today: string,
  dc: string,
  label: (child: PersonalChild, item: ChildItem, term: ChildTerm) => string,
  space?: string,
): DueSource[] {
  const floor = addPlanDays(today, -OVERDUE_GRACE_DAYS);
  return children.flatMap((c) =>
    c.items.flatMap((i) =>
      i.terms
        .filter((t) => !t.paidOn && t.dueDate >= floor)
        .map((t): DueSource => ({
          id: `${c.id}:${i.id}:${t.id}`,
          title: c.name,
          sub: label(c, i, t),
          kind: 'bill',
          amount: t.amount ?? 0n,
          currency: c.currency || dc,
          cadence: 'yearly',
          interval: 1,
          secondDay: null,
          anchorDate: t.dueDate,
          nextDate: t.dueDate,
          endDate: t.dueDate,
          autoPay: false,
          income: false,
          reserved: false,
          href: childHref(c.id, space),
        })),
    ),
  );
}

// ─────────────────────────────────────────────────────────── report ──

/** Expenses tagged to one child, or to any child when `childId` is null. */
export const childTxns = (txns: readonly PersonalTxn[], childId: string | null): PersonalTxn[] =>
  txns.filter(
    (t) => t.kind === 'expense' && !!t.childId && (childId === null || t.childId === childId),
  );

export interface DayRange {
  readonly from: string;
  readonly to: string;
}

/** The calendar year holding `today`. */
export const calendarYear = (today: string): DayRange => ({
  from: `${today.slice(0, 4)}-01-01`,
  to: `${today.slice(0, 4)}-12-31`,
});

/** The school year holding `today`, starting on the 1st of `startMonth`. */
export function schoolYear(today: string, startMonth: number): DayRange {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  const start = m >= startMonth ? y : y - 1;
  const from = `${start}-${String(startMonth).padStart(2, '0')}-01`;
  const to = addPlanDays(`${start + 1}-${String(startMonth).padStart(2, '0')}-01`, -1);
  return { from, to };
}

const inRange = (d: string, r: DayRange): boolean => d >= r.from && d <= r.to;

/** Spend in a range and one currency, in total and by what it was for (largest first). */
export function spendBy(
  txns: readonly PersonalTxn[],
  range: DayRange,
  currency: string,
  otherLabel: string,
): { total: bigint; rows: { label: string; total: bigint }[] } {
  const by = new Map<string, bigint>();
  let total = 0n;
  for (const t of txns) {
    if (t.currency !== currency || !inRange(t.date, range)) continue;
    total += t.amount;
    const label = t.childFor?.trim() || otherLabel;
    by.set(label, (by.get(label) ?? 0n) + t.amount);
  }
  const rows = [...by]
    .map(([label, n]) => ({ label, total: n }))
    .sort((a, b) =>
      a.total === b.total ? a.label.localeCompare(b.label) : a.total > b.total ? -1 : 1,
    );
  return { total, rows };
}

/** Other currencies' spend in a range, named beside the main figure, never added to it. */
export function otherCurrencySpend(
  txns: readonly PersonalTxn[],
  range: DayRange,
  currency: string,
): { currency: string; amount: bigint }[] {
  const m = new Map<string, bigint>();
  for (const t of txns)
    if (t.currency !== currency && inRange(t.date, range))
      m.set(t.currency, (m.get(t.currency) ?? 0n) + t.amount);
  return [...m].map(([c, amount]) => ({ currency: c, amount }));
}

/** The next 12 months, this one first: what unpaid terms will ask for. Overdue counts in this month. */
export function upcomingByMonth(
  children: readonly PersonalChild[],
  today: string,
  currency: string,
): { month: string; total: bigint }[] {
  const now = monthKey(today);
  const first = Number(now.slice(0, 4)) * 12 + Number(now.slice(5, 7)) - 1;
  const keys = Array.from({ length: 12 }, (_, i) => {
    const n = first + i;
    return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`;
  });
  const totals = new Map(keys.map((k) => [k, 0n]));
  for (const c of children) {
    if (c.currency !== currency) continue;
    for (const i of c.items)
      for (const t of i.terms) {
        if (t.paidOn || !t.amount) continue;
        const k = t.dueDate < `${now}-01` ? now : monthKey(t.dueDate);
        if (totals.has(k)) totals.set(k, (totals.get(k) ?? 0n) + t.amount);
      }
  }
  return keys.map((month) => ({ month, total: totals.get(month) ?? 0n }));
}

/** Terms falling due in a range: what they ask for in all, and what of it is paid. */
export function paidVsDue(
  children: readonly PersonalChild[],
  range: (child: PersonalChild) => DayRange,
  currency: string,
): { due: bigint; paid: bigint; unknown: number } {
  let dueSum = 0n;
  let paid = 0n;
  let unknown = 0;
  for (const c of children) {
    if (c.currency !== currency) continue;
    const r = range(c);
    for (const i of c.items)
      for (const t of i.terms) {
        if (!inRange(t.dueDate, r)) continue;
        if (!t.amount) {
          unknown += 1;
          continue;
        }
        dueSum += t.amount;
        if (t.paidOn) paid += t.amount;
      }
  }
  return { due: dueSum, paid, unknown };
}

/** Every save-up plan still running: set aside so far against what is needed. */
export function savedVsNeeded(
  children: readonly PersonalChild[],
  currency: string,
  today: string,
): { saved: bigint; needed: bigint; plans: number } {
  let saved = 0n;
  let needed = 0n;
  let plans = 0;
  for (const c of children) {
    if (c.currency !== currency) continue;
    for (const i of c.items) {
      if (!i.plan || i.plan.dueDate < addPlanDays(today, -OVERDUE_GRACE_DAYS)) continue;
      const s = planStatus(i.plan, today);
      saved += s.saved;
      needed += i.plan.target;
      plans += 1;
    }
  }
  return { saved, needed, plans };
}

// ───────────────────────────────────────────────────────── screens ──

/** What one row of the Kids list shows: the next unpaid term, this year's spend, the tile letter. */
export function kidRowFigures(
  c: PersonalChild,
  tagged: readonly PersonalTxn[],
  today: string,
  spaceCurrency: string,
  locale?: string,
): { currency: CurrencyCode; next: DueTerm | null; spent: bigint; initial: string } {
  const child = withKidCurrency(c, spaceCurrency);
  return {
    currency: child.currency,
    next: unpaidTerms([child], today)[0] ?? null,
    spent: spendBy(childTxns(tagged, c.id), calendarYear(today), child.currency, '').total,
    initial: kidInitial(c.name, locale),
  };
}

/**
 * The Kids report's figures, for one child or all of them, in one currency. A child with no
 * currency of its own counts in the report's, the one its own screens show it in.
 */
export function kidsReportFigures(
  kids: readonly PersonalChild[],
  txns: readonly PersonalTxn[],
  reportCurrency: string,
  today: string,
  otherLabel: string,
) {
  const currency = kidCurrency(reportCurrency, reportCurrency);
  const all = kids.map((c) => withKidCurrency(c, currency));
  const cal = calendarYear(today);
  // One school year for the whole report only when every child starts on the same month.
  const months = [...new Set(all.map((c) => c.yearStartMonth))];
  const startMonth = months.length === 1 ? months[0] : null;
  const school: DayRange | null = startMonth ? schoolYear(today, startMonth) : null;
  const year = spendBy(txns, cal, currency, otherLabel);
  const term = school ? spendBy(txns, school, currency, otherLabel) : null;
  return {
    currency,
    year,
    term,
    others: otherCurrencySpend(txns, school ?? cal, currency),
    byItem: (term ?? year).rows,
    upcoming: upcomingByMonth(all, today, currency).filter((m) => m.total > 0n),
    pvd: paidVsDue(
      all,
      (c) => (c.yearStartMonth ? schoolYear(today, c.yearStartMonth) : cal),
      currency,
    ),
    saved: savedVsNeeded(all, currency, today),
  };
}
