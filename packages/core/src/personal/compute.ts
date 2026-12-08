/**
 * The sums the personal-finance ledger shows, and the date maths behind a
 * recurring rule. All pure and side-effect free — `today` is passed in, never
 * read from the clock here — so the whole thing is unit-testable without a
 * device, which is the point of keeping it in core.
 */

import { deterministicId } from '../ids';
import type { CurrencyCode } from '../money/currency';
import { isInvestmentCategory } from './sources';
import type {
  Cadence,
  PersonalBudget,
  PersonalLoan,
  PersonalRecurring,
  PersonalTxn,
} from './types';

// ─────────────────────────────────────────────────────── date helpers ──

interface Ymd {
  readonly y: number;
  readonly m: number;
  readonly d: number;
}

function parseYmd(date: string): Ymd | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  // Reject impossible calendar dates (Feb 30, Apr 31, …). Checking against the
  // real month length — not a flat 1–31 — matters because callers feed the day
  // straight into `Date.UTC`, which silently rolls an impossible day into the
  // next month rather than treating it as the malformed input it is.
  if (m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return null;
  return { y, m, d };
}

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function fmtYmd(y: number, m: number, d: number): string {
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** Days in month `m` (1-12) of year `y`, leap years handled. */
function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/**
 * `date` advanced by `interval` cadence units. Month/year steps clamp the day to
 * the target month's length (Jan 31 + 1 month → Feb 28/29), so a rule anchored
 * on the 31st never skips a short month. Weekly steps are exact 7-day hops.
 *
 * `semimonthly` steps a whole month here, because a second day of the month is
 * a property of the *rule* and this function only sees a date. Walking a
 * twice-a-month rule goes through `stepOccurrence` below, which has the rule.
 */
export function addToDate(date: string, cadence: Cadence, interval: number): string {
  const p = parseYmd(date);
  if (!p) return date;
  const step = interval > 0 ? Math.floor(interval) : 1;

  if (cadence === 'weekly') {
    const t = new Date(Date.UTC(p.y, p.m - 1, p.d + 7 * step));
    return fmtYmd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
  }
  if (cadence === 'yearly') {
    const y = p.y + step;
    return fmtYmd(y, p.m, Math.min(p.d, daysInMonth(y, p.m)));
  }
  // monthly, and semimonthly without the rule to say where its other day is
  const total = p.m - 1 + (cadence === 'semimonthly' ? 1 : step);
  const y = p.y + Math.floor(total / 12);
  const m = (total % 12) + 1;
  return fmtYmd(y, m, Math.min(p.d, daysInMonth(y, m)));
}

/**
 * The occurrence that follows `date` for one rule — `addToDate` for every
 * cadence but `semimonthly`, which needs both of the rule's month days.
 *
 * Twice a month is two dates, not an interval: pay days on the 1st and the 16th
 * are fifteen days apart in one direction and thirteen to sixteen in the other,
 * and anything that steps by a fixed number of days drifts off the calendar
 * within the year. So this walks day-of-month to day-of-month, clamping each to
 * the month it lands in — a rule on the 15th and the 31st fires on the 15th and
 * the 28th in February, which is what a payroll actually does.
 */
export function stepOccurrence(
  rule: Pick<PersonalRecurring, 'cadence' | 'interval' | 'secondDay' | 'anchorDate'>,
  date: string,
): string {
  if (rule.cadence !== 'semimonthly' || rule.secondDay === null) {
    return anchoredStep(rule, date) ?? addToDate(date, rule.cadence, rule.interval);
  }
  const p = parseYmd(date);
  const anchor = parseYmd(rule.anchorDate);
  if (!p || !anchor) return date;

  const [lo, hi] =
    anchor.d <= rule.secondDay ? [anchor.d, rule.secondDay] : [rule.secondDay, anchor.d];
  const clamp = (y: number, m: number, d: number): number => Math.min(d, daysInMonth(y, m));

  if (p.d < clamp(p.y, p.m, lo)) return fmtYmd(p.y, p.m, clamp(p.y, p.m, lo));
  if (p.d < clamp(p.y, p.m, hi)) return fmtYmd(p.y, p.m, clamp(p.y, p.m, hi));
  const y = p.m === 12 ? p.y + 1 : p.y;
  const m = p.m === 12 ? 1 : p.m + 1;
  return fmtYmd(y, m, clamp(y, m, lo));
}

/**
 * The first occurrence strictly after `date`, counted from the anchor
 * (`anchor + k * interval`) rather than from `date` itself — the anchor's day of
 * month is remembered, so a rule on the 31st goes 31, 28 (29), 31, 30, 31 instead
 * of settling on 28 after February, and a Feb 29 yearly rule comes back to
 * Feb 29 in leap years. Null when the anchor or date is malformed, the date is
 * before the anchor, or the date is not on the rule's grid (the caller then
 * steps from the date as it always did).
 * Walks at most a few steps from a closed-form estimate.
 */
function anchoredStep(
  rule: Pick<PersonalRecurring, 'cadence' | 'interval' | 'anchorDate'>,
  date: string,
): string | null {
  return nextOnGrid(rule, date, true);
}

/**
 * The first anchor-grid occurrence strictly after `date`. With `onGridOnly`, null
 * unless `date` is itself on the grid (the personal ledger's conservative rule);
 * without it any date works (a group rule resuming from today).
 */
export function nextOnGrid(
  rule: Pick<PersonalRecurring, 'cadence' | 'interval' | 'anchorDate'>,
  date: string,
  onGridOnly = false,
): string | null {
  const p = parseYmd(date);
  const a = parseYmd(rule.anchorDate);
  if (!p || !a || date < rule.anchorDate || rule.cadence === 'semimonthly') return null;
  const step = rule.interval > 0 ? Math.floor(rule.interval) : 1;
  const months = (p.y - a.y) * 12 + (p.m - a.m);
  const estimate =
    rule.cadence === 'weekly'
      ? Math.floor(dayDelta(rule.anchorDate, date) / (7 * step))
      : Math.floor(months / (rule.cadence === 'yearly' ? 12 * step : step));
  const at = (k: number): string =>
    k <= 0 ? rule.anchorDate : addToDate(rule.anchorDate, rule.cadence, step * k);
  let k = Math.max(0, estimate - 1);
  while (at(k) <= date) k += 1;
  // Only when `date` is itself one of the rule's occurrences. A date off the
  // grid (an edited next date, a hand-set start) keeps stepping from itself, as
  // it always has.
  return !onGridOnly || (k > 0 && at(k - 1) === date) ? at(k) : null;
}

/** The YYYY-MM a date falls in. */
export function monthKey(date: string): string {
  return date.slice(0, 7);
}

/**
 * Whole days from `from` to `to` (both YYYY-MM-DD); negative when `to` precedes
 * `from`. Counted on the UTC calendar so a DST change never makes a day 23 or 25
 * hours — the same reason the recurring maths uses `Date.UTC`. 0 for a malformed
 * date, so a caller can render a fallback rather than crash. (Named `dayDelta`,
 * not `daysBetween`, to avoid colliding with the trip helper of that name, which
 * returns a range of dates.)
 */
export function dayDelta(from: string, to: string): number {
  const a = parseYmd(from);
  const b = parseYmd(to);
  if (!a || !b) return 0;
  const ta = Date.UTC(a.y, a.m - 1, a.d);
  const tb = Date.UTC(b.y, b.m - 1, b.d);
  return Math.round((tb - ta) / 86_400_000);
}

/**
 * The `count` month keys (YYYY-MM) ending at `month`, oldest first — the window
 * a short trend reads over. `recentMonths('2026-08', 3)` → `['2026-06',
 * '2026-07', '2026-08']`. Pure integer maths on the year/month, so it rolls year
 * boundaries without a `Date`. A malformed `month`, or a `count` that is not a
 * positive integer (rejecting `0`, negatives, fractions, `NaN`, and `Infinity`),
 * yields `[month]` so a caller always has at least the anchor to show.
 */
export function recentMonths(month: string, count: number): string[] {
  const p = /^(\d{4})-(\d{2})$/.exec(month);
  // `count < 1` alone lets `NaN` (loop never runs → `[]`), `Infinity` (runaway
  // loop), and fractions (skewed keys) slip through, so require a safe integer.
  if (!p || !Number.isInteger(count) || count < 1) return [month];
  const mm = Number(p[2]);
  // The regex admits `2026-00` / `2026-13`; reject an out-of-range month so a bad
  // anchor falls back to itself rather than generating skewed keys.
  if (mm < 1 || mm > 12) return [month];
  const base = Number(p[1]) * 12 + (mm - 1);
  const out: string[] = [];
  for (let k = count - 1; k >= 0; k -= 1) {
    const idx = base - k;
    const y = Math.floor(idx / 12);
    const m = (idx % 12) + 1;
    out.push(`${y}-${pad(m)}`);
  }
  return out;
}

// ────────────────────────────────────────────────────────── recurring ──

/** Whether a rule is live and its next occurrence is on or before `today`. */
export function isRecurringDue(rule: PersonalRecurring, today: string): boolean {
  if (!rule.active) return false;
  if (rule.endDate !== null && rule.nextDate > rule.endDate) return false;
  return rule.nextDate <= today;
}

export interface RecurringCatchUp {
  /** Every occurrence date from `nextDate` up to and including `today`. */
  readonly dates: readonly string[];
  /** Where the rule's `nextDate` should move to after these post. */
  readonly nextDate: string;
}

/**
 * Every occurrence a rule owes between its `nextDate` and `today` — more than
 * one when the app has not been opened in a while — plus where `nextDate` lands
 * afterwards. Capped so a far-past anchor can never mint an unbounded run.
 */
export function recurringCatchUp(
  rule: PersonalRecurring,
  today: string,
  cap = 60,
): RecurringCatchUp {
  const dates: string[] = [];
  let cursor = rule.nextDate;
  let guard = 0;
  while (cursor <= today && guard < cap) {
    if (rule.endDate !== null && cursor > rule.endDate) break;
    dates.push(cursor);
    cursor = stepOccurrence(rule, cursor);
    guard += 1;
  }
  return { dates, nextDate: cursor };
}

/** Move a resumed rule past every occurrence that became due while it was paused. */
export function skipOverdueOccurrences(rule: PersonalRecurring, today: string): string {
  let cursor = rule.nextDate;
  for (let guard = 0; cursor <= today && guard < 10_000; guard += 1) {
    if (rule.endDate !== null && cursor > rule.endDate) break;
    const next = stepOccurrence(rule, cursor);
    if (next <= cursor) break;
    cursor = next;
  }
  return cursor;
}

/** The latest occurrence due today, used to avoid silently back-filling history. */
export function latestDueOccurrence(rule: PersonalRecurring, today: string): string | null {
  let cursor = rule.nextDate;
  let latest: string | null = null;
  for (let guard = 0; cursor <= today && guard < 10_000; guard += 1) {
    if (rule.endDate !== null && cursor > rule.endDate) break;
    latest = cursor;
    const next = stepOccurrence(rule, cursor);
    if (next <= cursor) break;
    cursor = next;
  }
  return latest;
}

/**
 * A stable record id for one occurrence of a recurring rule, derived from the
 * rule and the occurrence date. Deterministic on purpose: whichever path posts
 * an occurrence — the auto catch-up on open, or a manual "add now", even racing
 * — writes the *same* id, so the upsert-by-id collapses them to one row instead
 * of minting two UUIDs for the same date. Two FNV-1a passes fill a uuid-shaped
 * 32 hex string; Postgres's `uuid` accepts the grouping and a per-user ledger
 * makes a collision vanishingly unlikely.
 */
const sharedOccurrenceIds = new Set<string>();
export function isSharedOccurrenceId(
  id: string,
  fields?: Readonly<Record<string, readonly [unknown, string]>>,
): boolean {
  if (sharedOccurrenceIds.has(id)) return true;
  // After a restart the set is empty: recognise the id from the record's own rule and date.
  const rule = fields?.recurringId?.[0];
  const date = fields?.occurrenceDate?.[0] ?? fields?.date?.[0];
  return (
    typeof rule === 'string' &&
    typeof date === 'string' &&
    deterministicId(`${rule}:${date}`) === id
  );
}

export function recurringOccurrenceId(ruleId: string, date: string): string {
  // The seed is unchanged from when this hashed inline: every occurrence already
  // written carries an id derived from exactly this string, and a different seed
  // here would orphan all of them.
  const id = deterministicId(`${ruleId}:${date}`);
  sharedOccurrenceIds.add(id);
  return id;
}

// ──────────────────────────────────────────────────────── occurrences ──

/**
 * What became of one scheduled occurrence.
 *
 * - `received` — a real entry claimed it. The money is in the ledger.
 * - `due` — its date has come but the period it belongs to is still running.
 *   Not late, not a problem: this is this month's rent on the 6th.
 * - `missed` — the whole period passed and nothing claimed it. The only status
 *   that is an accusation, and it is only ever made about the past.
 * - `future` — not yet due.
 */
export type OccurrenceStatus = 'received' | 'due' | 'missed' | 'future';

export interface Occurrence {
  /** Stable key for this occurrence: `2026-09` monthly, `2026-09.1`/`.2` for
   *  the two halves of a twice-a-month rule, the date itself when weekly. */
  readonly periodKey: string;
  /** YYYY-MM-DD the money was expected. */
  readonly dueDate: string;
  /** What the rule says should arrive. */
  readonly expected: bigint;
  readonly status: OccurrenceStatus;
  /** The entry that claimed it, if any. */
  readonly txn: PersonalTxn | null;
  /** What actually arrived — may differ from `expected` (the tenant paid short,
   *  the salary carried a bonus). Null until something claims the occurrence. */
  readonly actual: bigint | null;
}

/** A hard ceiling on the walk, so a rule anchored decades ago cannot spin. */
const OCCURRENCE_CAP = 600;

/**
 * Every occurrence of one rule inside a date range, and what became of each.
 *
 * Oldest first. Three decisions worth keeping in view:
 *
 * **Occurrences are derived, never stored.** The walk starts at `anchorDate`
 * and steps by the rule's own cadence; `nextDate` — which the legacy auto-post
 * path advances — is not consulted. That is what lets the ledger show months
 * from *before* the rule was written down: set the start date back and the
 * history appears, which is the only honest way to enter a year of rent you
 * have already collected.
 *
 * **A real entry claims an occurrence by falling inside its window, not by
 * matching its date.** Rent due on the 5th and paid on the 7th is that month's
 * rent. Matching on the exact date — which is what the auto-post path does —
 * would call a real payment a miss and then offer to record it a second time.
 * The window runs from one due date up to (not including) the next.
 *
 * **A claim is used once.** Two payments inside one window leave the second
 * unclaimed rather than marking two months received; it still counts in the
 * month's totals as an ordinary entry, because it is one.
 */
export function occurrences(
  rule: PersonalRecurring,
  txns: readonly PersonalTxn[],
  range: { readonly from: string; readonly to: string },
  today: string,
): Occurrence[] {
  if (rule.anchorDate === '') return [];

  // Walk the whole schedule from the anchor to the end of the range. Dates
  // before `range.from` are walked but not returned — they are what makes the
  // window arithmetic right for the first date that *is* returned.
  const last = rule.endDate !== null && rule.endDate < range.to ? rule.endDate : range.to;
  const dates: string[] = [];
  let cursor = rule.anchorDate;
  let guard = 0;
  while (cursor <= last && guard < OCCURRENCE_CAP) {
    dates.push(cursor);
    const next = stepOccurrence(rule, cursor);
    // A cadence that cannot advance (a malformed anchor) would loop forever.
    if (next <= cursor) break;
    cursor = next;
    guard += 1;
  }
  if (dates.length === 0) return [];

  // One more step past the end, so the last occurrence has a closing edge.
  const windowEnd = (index: number): string =>
    index + 1 < dates.length ? dates[index + 1]! : stepOccurrence(rule, dates[dates.length - 1]!);

  const mine = txns
    .filter((txn) => txn.recurringId === rule.id)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : 1));
  const claimed = new Set<string>();

  const out: Occurrence[] = [];
  for (let i = 0; i < dates.length; i += 1) {
    const dueDate = dates[i]!;
    if (dueDate < range.from) continue;
    const end = windowEnd(i);
    const txn = mine.find((t) => !claimed.has(t.id) && t.date >= dueDate && t.date < end) ?? null;
    if (txn) claimed.add(txn.id);

    const status: OccurrenceStatus = txn
      ? 'received'
      : dueDate > today
        ? 'future'
        : // The period is still running, so nothing has gone wrong yet.
          today < end
          ? 'due'
          : 'missed';

    out.push({
      periodKey: periodKeyFor(rule, dueDate),
      dueDate,
      expected: rule.amount,
      status,
      txn,
      actual: txn ? txn.amount : null,
    });
  }
  return out;
}

/** A key that reads as the period rather than the date, where there is one. */
function periodKeyFor(rule: PersonalRecurring, dueDate: string): string {
  if (rule.cadence === 'weekly') return dueDate;
  if (rule.cadence !== 'semimonthly') return monthKey(dueDate);
  // Which half of the month this is. The anchor's own day starts the pair, so
  // an even offset from it is the first of the month's two.
  const anchorDay = Number(rule.anchorDate.slice(8, 10));
  const day = Number(dueDate.slice(8, 10));
  const first = rule.secondDay === null || anchorDay <= rule.secondDay ? anchorDay : rule.secondDay;
  return `${monthKey(dueDate)}.${day <= first ? 1 : 2}`;
}

export interface MonthOutlook extends MonthlySummary {
  /** Income the rules say is still coming this month and has not arrived. */
  readonly expectedIncome: bigint;
  /** Spending the rules say is still to leave this month. */
  readonly expectedExpense: bigint;
}

/**
 * A month with both halves of the truth: what actually moved, and what the
 * recurring rules still expect to move.
 *
 * They are kept apart on purpose. Folding the expected figure into the total
 * would have the ledger assert money nobody has received, which is the one
 * thing a ledger must never do; leaving it out entirely would hide the fact
 * that the month is not finished. So: both, side by side, each labelled.
 */
export function monthOutlook(
  txns: readonly PersonalTxn[],
  recurrings: readonly PersonalRecurring[],
  month: string,
  currency: CurrencyCode,
  today: string,
): MonthOutlook {
  const base = monthlySummary(txns, month, currency);
  const range = monthRange(month);
  let expectedIncome = 0n;
  let expectedExpense = 0n;
  if (range) {
    for (const rule of recurrings) {
      if (!rule.active || rule.currency !== currency) continue;
      for (const occurrence of occurrences(rule, txns, range, today)) {
        if (occurrence.status === 'received') continue;
        if (rule.txnKind === 'income') expectedIncome += occurrence.expected;
        else expectedExpense += occurrence.expected;
      }
    }
  }
  return { ...base, expectedIncome, expectedExpense };
}

/** First and last day of a YYYY-MM month, or null if it is not one. */
export function monthRange(month: string): { from: string; to: string } | null {
  const p = /^(\d{4})-(\d{2})$/.exec(month);
  if (!p) return null;
  const y = Number(p[1]);
  const m = Number(p[2]);
  if (m < 1 || m > 12) return null;
  return { from: `${month}-01`, to: `${month}-${pad(daysInMonth(y, m))}` };
}

export interface DueOccurrence {
  readonly rule: PersonalRecurring;
  readonly occurrence: Occurrence;
}

/**
 * Everything a month is still waiting for, oldest first — the "due this month"
 * list. `missed` occurrences from the same month come with it, because a rent
 * that did not arrive on the 5th is exactly what somebody opening the app on
 * the 20th wants to be shown.
 */
export function dueInMonth(
  txns: readonly PersonalTxn[],
  recurrings: readonly PersonalRecurring[],
  month: string,
  currency: CurrencyCode,
  today: string,
): DueOccurrence[] {
  const range = monthRange(month);
  if (!range) return [];
  const out: DueOccurrence[] = [];
  for (const rule of recurrings) {
    if (!rule.active || rule.currency !== currency) continue;
    for (const occurrence of occurrences(rule, txns, range, today)) {
      if (occurrence.status === 'due' || occurrence.status === 'missed') {
        out.push({ rule, occurrence });
      }
    }
  }
  return out.sort((a, b) =>
    a.occurrence.dueDate < b.occurrence.dueDate
      ? -1
      : a.occurrence.dueDate > b.occurrence.dueDate
        ? 1
        : a.rule.id < b.rule.id
          ? -1
          : 1,
  );
}

/**
 * The occurrences an auto-posting rule still owes, with the ones already on the
 * books removed — and removed by **id**, not by date.
 *
 * That distinction is the whole reason this is a function rather than a filter
 * at the call site. An occurrence's record id is derived from the rule and its
 * *due* date, so a hand-recorded period and an auto-posted one are the same row.
 * Rent due on the 5th, recorded as arriving on the 7th for less than expected,
 * looks absent to anything matching on the date — and re-minting it would not
 * duplicate the entry, it would overwrite the figure somebody typed. Asking
 * whether the id exists is what makes the catch-up safe to run on every open.
 */
export function unpostedOccurrences(
  rule: PersonalRecurring,
  txns: readonly PersonalTxn[],
  today: string,
  cap = 60,
): RecurringCatchUp {
  const { dates, nextDate } = recurringCatchUp(rule, today, cap);
  const known = new Set(txns.map((txn) => txn.id));
  return {
    dates: dates.filter((date) => !known.has(recurringOccurrenceId(rule.id, date))),
    nextDate,
  };
}

export interface UpcomingRecurring {
  readonly rule: PersonalRecurring;
  /** The rule's next occurrence date (its `nextDate`). May be on or before
   *  `today` for a manual rule that has come due but not been posted. */
  readonly date: string;
}

/**
 * The soonest recurring occurrence still ahead — the "Upcoming: rent tomorrow"
 * the Me tab previews above the plain due count. The active, not-yet-ended rule
 * with the earliest `nextDate` wins; ties break on the rule id so the pick is
 * stable. `null` when nothing is scheduled. `today` bounds nothing here (the
 * soonest is shown whether it is future or an unposted overdue) — the caller
 * turns the gap into words with `dayDelta`.
 */
export function nextRecurring(
  recurrings: readonly PersonalRecurring[],
  // `today` is part of the signature so the caller reads naturally and a future
  // "only ahead of today" rule has a home; the current pick is the soonest
  // regardless, so it is not read yet.
  _today: string,
): UpcomingRecurring | null {
  let best: UpcomingRecurring | null = null;
  for (const rule of recurrings) {
    if (!rule.active) continue;
    if (rule.endDate !== null && rule.nextDate > rule.endDate) continue;
    if (
      best === null ||
      rule.nextDate < best.date ||
      (rule.nextDate === best.date && rule.id < best.rule.id)
    ) {
      best = { rule, date: rule.nextDate };
    }
  }
  return best;
}

// ─────────────────────────────────────────────────────────── summaries ──

export interface MonthlySummary {
  /** Money in, not counting investment withdrawals. */
  readonly income: bigint;
  /** Money out, including what was invested (net of withdrawals): the figure
   *  that lowers Available. Spent is `expense − invested`. */
  readonly expense: bigint;
  /** Put into investments this month, less what was taken out. */
  readonly invested: bigint;
  /** income − expense; negative means you spent more than you took in. */
  readonly net: bigint;
}

/** Entries counted by the monthly income figure and its drill-down list. */
export function monthlyIncomeEntries(
  txns: readonly PersonalTxn[],
  month: string,
  currency: CurrencyCode,
): PersonalTxn[] {
  return txns.filter(
    (txn) =>
      txn.kind === 'income' &&
      txn.currency === currency &&
      monthKey(txn.date) === month &&
      !isInvestmentCategory(txn.category),
  );
}

/** Entries counted by Personal Home's monthly Spent figure. */
export function monthlySpendEntries(
  txns: readonly PersonalTxn[],
  month: string,
  currency: CurrencyCode,
): PersonalTxn[] {
  return txns.filter(
    (txn) =>
      txn.kind === 'expense' &&
      txn.currency === currency &&
      monthKey(txn.date) === month &&
      !isInvestmentCategory(txn.category) &&
      txn.loanId === null &&
      !(txn as PersonalTxn & { deletedAt?: string | null }).deletedAt,
  );
}

/** Income, expense and net for one month and currency. */
export function monthlySummary(
  txns: readonly PersonalTxn[],
  month: string,
  currency: CurrencyCode,
): MonthlySummary {
  const income = monthlyIncomeEntries(txns, month, currency).reduce(
    (sum, txn) => sum + txn.amount,
    0n,
  );
  let expense = 0n;
  let invested = 0n;
  for (const txn of txns) {
    if (txn.currency !== currency) continue;
    if (monthKey(txn.date) !== month) continue;
    if (isInvestmentCategory(txn.category)) {
      invested += txn.kind === 'income' ? -txn.amount : txn.amount;
    } else if (txn.kind !== 'income') expense += txn.amount;
  }
  return { income, expense: expense + invested, invested, net: income - expense - invested };
}

/** Monthly totals split by currency so callers never combine unlike units. */
export function monthlySummariesByCurrency(
  txns: readonly PersonalTxn[],
  month: string,
): { currency: CurrencyCode; summary: MonthlySummary }[] {
  const currencies = [
    ...new Set(txns.filter((txn) => monthKey(txn.date) === month).map((txn) => txn.currency)),
  ];
  return currencies.map((currency) => ({
    currency,
    summary: monthlySummary(txns, month, currency),
  }));
}

/**
 * The share of a month's income that was kept: (income − expense) / income, as a
 * fraction. `null` when there was no income to measure against — a rate needs a
 * denominator, and "0% saved" would wrongly imply money came in and all went
 * out. Negative when spending ran past income (you dipped into savings).
 */
export function savingsRate(income: bigint, expense: bigint): number | null {
  if (income <= 0n) return null;
  return Number(income - expense) / Number(income);
}

export interface CategorySpend {
  /** The stored category value — a built-in key, a custom-tag id, or null for an
   *  uncategorised entry. The UI resolves it to a name and a colour. */
  readonly category: string | null;
  readonly spent: bigint;
  /** This category's share of the month's total spend, 0–1 (0 when nothing was
   *  spent). Kept as a float for a bar width; the money itself stays bigint. */
  readonly share: number;
}

/**
 * "Where did my money go" — one month's expense split by category, in a single
 * currency, sorted biggest spend first. Every expense txn counts (loan
 * repayments included, an uncategorised one under `null`) so the totals add up to
 * the month's `expense` in `monthlySummary` — the figure the hero shows. Ties
 * break on the category key so the order is stable between renders.
 */
export function categoryBreakdown(
  txns: readonly PersonalTxn[],
  month: string | null,
  currency: CurrencyCode,
): CategorySpend[] {
  const totals = new Map<string | null, bigint>();
  let total = 0n;
  for (const txn of txns) {
    if (txn.kind !== 'expense') continue;
    if (isInvestmentCategory(txn.category)) continue;
    if (txn.currency !== currency) continue;
    if (month !== null && monthKey(txn.date) !== month) continue; // null = caller already scoped the txns
    totals.set(txn.category, (totals.get(txn.category) ?? 0n) + txn.amount);
    total += txn.amount;
  }
  return [...totals]
    .sort((a, b) => (b[1] === a[1] ? keyOrder(a[0], b[0]) : b[1] > a[1] ? 1 : -1))
    .map(([category, spent]) => ({
      category,
      spent,
      // Integer maths first, then one divide — no float ever touches the money.
      share: total > 0n ? Number((spent * 10_000n) / total) / 10_000 : 0,
    }));
}

// Stable order for two category keys, nulls last.
function keyOrder(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a < b ? -1 : 1;
}

export interface MonthCashflow extends MonthlySummary {
  readonly month: string;
}

/**
 * Income, expense and net for each of `months` (in the order given) in one
 * currency — the shape a short saved-vs-spent trend reads over. Each month is
 * just a `monthlySummary`, so the figures match the hero exactly. Pair it with
 * `recentMonths` to get the last N months ending at the browsed month.
 */
export function cashflowTrend(
  txns: readonly PersonalTxn[],
  months: readonly string[],
  currency: CurrencyCode,
): MonthCashflow[] {
  return months.map((month) => ({ month, ...monthlySummary(txns, month, currency) }));
}

export interface SpendDelta {
  /** Last month's expense in this currency — the figure being compared against. */
  readonly prevExpense: bigint;
  /** This month's expense minus last month's; positive means you spent more. */
  readonly delta: bigint;
}

/**
 * How this month's spend compares to the month before it, for a one-line
 * "you spent X more/less than last month" insight. `null` when there is nothing
 * honest to say: a bad anchor, or a prior month with no activity at all (income
 * or expense) in this currency — comparing against a month you did not use would
 * read as "you spent everything more", which is noise, not signal. A prior month
 * that was used but happened to have zero expense is a real comparison and is
 * kept (the delta is simply this month's whole spend).
 */
export function spendDelta(
  txns: readonly PersonalTxn[],
  month: string,
  currency: CurrencyCode,
): SpendDelta | null {
  const [prev] = recentMonths(month, 2);
  // recentMonths always yields at least one key; a malformed anchor collapses the
  // window to `[month]`, so `prev === month` (or undefined) means no prior to read.
  if (prev === undefined || prev === month) return null;
  const current = monthlySummary(txns, month, currency);
  const prior = monthlySummary(txns, prev, currency);
  if (prior.income <= 0n && prior.expense <= 0n) return null; // month never used
  // Spent, not invested: putting money aside is not a spending change.
  const prevSpent = prior.expense - prior.invested;
  return { prevExpense: prevSpent, delta: current.expense - current.invested - prevSpent };
}

// ─────────────────────────────────────────────────────────────── loans ──

/**
 * What is still outstanding on a loan: the principal less every repayment linked
 * to it (a txn carrying its `loanId`); not floored, so an overpayment reads negative. A `borrowed` loan is
 * repaid with expense txns, a `lent` one with income txns; either way the linked
 * amounts reduce what remains, so the sum is over both.
 */
export function loanOutstanding(loan: PersonalLoan, txns: readonly PersonalTxn[]): bigint {
  let paid = 0n;
  for (const txn of txns) {
    if (txn.loanId === loan.id) paid += txn.amount;
  }
  return loan.principal - paid;
}

// ───────────────────────────────────────────────────────────── budgets ──

export interface PersonalBudgetProgress {
  readonly spent: bigint;
  readonly limit: bigint;
  /** limit − spent; negative means over budget. */
  readonly remaining: bigint;
  /** 0–1+ share of the cap used (0 when the cap is 0). */
  readonly ratio: number;
}

/** The single spend figure used throughout Personal Home and its monthly budget. */
export function personalHomeSpent(
  txns: readonly PersonalTxn[],
  month: string,
  currency: CurrencyCode,
): bigint {
  return monthlySpendEntries(txns, month, currency).reduce((sum, txn) => sum + txn.amount, 0n);
}

/**
 * Spend against one budget for a month: everyday expense txns in the budget's
 * currency, in that month, matching its category (or all categories for an
 * overall budget). Loan repayments are excluded — a budget is about spending,
 * not paying down a debt.
 */
export function personalBudgetProgress(
  budget: PersonalBudget,
  txns: readonly PersonalTxn[],
  month: string,
): PersonalBudgetProgress {
  let spent = budget.category === null ? personalHomeSpent(txns, month, budget.currency) : 0n;
  if (budget.category !== null)
    for (const txn of txns) {
      if (
        txn.kind === 'expense' &&
        !isInvestmentCategory(txn.category) &&
        txn.loanId === null &&
        txn.currency === budget.currency &&
        monthKey(txn.date) === month &&
        txn.category === budget.category
      ) {
        spent += txn.amount;
      }
    }
  const remaining = budget.limit - spent;
  const ratio = budget.limit > 0n ? Number(spent) / Number(budget.limit) : 0;
  return { spent, limit: budget.limit, remaining, ratio };
}

export interface OverBudget {
  readonly budget: PersonalBudget;
  /** How far past the cap this month's spend ran, in minor units (always > 0). */
  readonly over: bigint;
}

/**
 * The single worst over-budget category this month — the one whose spend runs
 * furthest past its cap — so the Me tab can name it, not just count how many are
 * over. `null` when nothing is over budget. Ties break on the budget id so the
 * pick is stable.
 *
 * Scoped to one `currency`: overages live in different currencies' minor units,
 * which do not compare (₹500 over is not "less" than $6 over), and the caller
 * formats the winner in a single display currency. Budgets in another currency
 * are skipped rather than silently mislabelled — pass the same currency the
 * screen formats with.
 */
export function worstOverBudget(
  budgets: readonly PersonalBudget[],
  txns: readonly PersonalTxn[],
  month: string,
  currency: CurrencyCode,
): OverBudget | null {
  let worst: OverBudget | null = null;
  for (const budget of budgets) {
    if (budget.currency !== currency) continue;
    const { remaining } = personalBudgetProgress(budget, txns, month);
    if (remaining >= 0n) continue;
    const over = -remaining;
    if (
      worst === null ||
      over > worst.over ||
      (over === worst.over && budget.id < worst.budget.id)
    ) {
      worst = { budget, over };
    }
  }
  return worst;
}
