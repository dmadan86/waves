/**
 * Today's target: the most that can be spent today (and, by the same maths, this
 * week) while every day up to the next payday stays at or above the buffer.
 * Built on the dated ledger, not a month average, so tomorrow's salary is never
 * spent today.
 */
import type { CurrencyCode } from '../money/currency';
import { dayDelta } from '../personal/compute';
import { addPlanDays, weekStartOf } from '../personal/plan';
import type { PersonalTxn } from '../personal/types';
import { isEveryday } from './baseline';
import { incomeByDay } from './income';
import { roundTarget } from './rounding';
import { floorDiv } from './stats';
import type {
  Baseline,
  DataNeed,
  ExplainLine,
  ForecastConfidence,
  GoalPlan,
  IncomeStream,
  Ledger,
  TodayTarget,
} from './types';

/** Weeks of history for a medium / high reading. */
const MEDIUM_WEEKS = 2;
const HIGH_WEEKS = 6;

export interface ConfidenceRead {
  readonly level: ForecastConfidence;
  /** Ordered: the UI asks only the first (one question at a time). */
  readonly dataNeeded: readonly DataNeed[];
}

/** How far to trust the numbers, and the single most useful thing to add next. */
export function forecastConfidence(
  streams: readonly IncomeStream[],
  baseline: Baseline,
  openingKnown: boolean,
): ConfidenceRead {
  const needs: DataNeed[] = [];
  if (streams.length === 0) needs.push({ kind: 'income' });
  const weeks = baseline.weeksWithData;
  if (weeks < HIGH_WEEKS) {
    needs.push({
      kind: 'history',
      weeks: (weeks < MEDIUM_WEEKS ? MEDIUM_WEEKS : HIGH_WEEKS) - weeks,
    });
  }
  if (!openingKnown) needs.push({ kind: 'cash' });
  const level: ForecastConfidence =
    streams.length === 0 || weeks < MEDIUM_WEEKS
      ? 'low'
      : weeks < HIGH_WEEKS || !openingKnown
        ? 'medium'
        : 'high';
  return { level, dataNeeded: needs };
}

export interface TargetInput {
  readonly today: string;
  readonly currency: CurrencyCode;
  readonly txns: readonly PersonalTxn[];
  readonly streams: readonly IncomeStream[];
  readonly ledger: Ledger;
  readonly buffer: bigint;
  readonly goals: readonly GoalPlan[];
  readonly confidence: ConfidenceRead;
}

/** Cash assumed when the user gave no cash in hand: this month's entries so far, never below 0. */
export function estimatedOpening(
  txns: readonly PersonalTxn[],
  today: string,
  currency: CurrencyCode,
): bigint {
  const first = `${today.slice(0, 7)}-01`;
  let net = 0n;
  for (const t of txns) {
    if (t.currency !== currency || t.date < first || t.date >= today) continue;
    net += t.kind === 'income' ? t.amount : -t.amount;
  }
  return net > 0n ? net : 0n;
}

/** With scheduled pay but none in sight, protect at most this many days. */
const MAX_PROTECT = 92;

/**
 * Null when there is nothing to plan from (no income known). Otherwise
 * `today` = min over the days up to the next payday of
 * (free cash by that day − buffer) ÷ days so far, less each goal's daily share,
 * rounded down. The tightest day sets the cap.
 */
export function todayTarget(input: TargetInput): TodayTarget | null {
  const { today, currency, txns, streams, ledger, buffer, goals, confidence } = input;
  if (streams.length === 0) return null;
  const days = ledger.days;
  const extra = ledger.openingKnown ? 0n : estimatedOpening(txns, today, currency);

  // The stretch to protect: up to the day before the next fixed payday.
  const scheduled = streams.filter(
    (s) => s.shape === 'fixed' || s.shape === 'periodic' || s.shape === 'rental',
  );
  const pay = incomeByDay(scheduled, today, days.length);
  const payIdx = pay.findIndex((p, i) => i > 0 && p.low > 0n);
  const variableOnly = scheduled.length === 0;
  const sunday = addPlanDays(weekStartOf(today), 6);
  const horizonEnd =
    payIdx > 0
      ? days[payIdx - 1]!.date
      : variableOnly
        ? sunday
        : days[Math.min(days.length, MAX_PROTECT) - 1]!.date;
  const last = Math.min(dayDelta(today, horizonEnd), days.length - 1);

  const live = goals.filter((g) => g.status !== 'done');
  const goalPerDay = live.reduce((s, g) => s + g.perDay, 0n);
  /** Put aside by the end of day i (0-based): each goal's daily share, never past what it needs. */
  const aside = (i: number): bigint =>
    live.reduce((s, g) => {
      const so = g.perDay * BigInt(i + 1);
      return s + (so < g.remaining ? so : g.remaining);
    }, 0n);

  let capIdx = 0;
  let cap: bigint | null = null;
  for (let i = 0; i <= last; i += 1) {
    const free = days[i]!.committed + extra - buffer - aside(i);
    const per = floorDiv(free, BigInt(i + 1));
    if (cap === null || per < cap) {
      cap = per;
      capIdx = i;
    }
  }
  const perDay = cap ?? 0n;
  const todayCap = perDay > 0n ? roundTarget(perDay, currency) : 0n;

  // Week: the same ledger up to Sunday, even spread, every day kept at or above the buffer.
  const weekLast = Math.min(dayDelta(today, sunday), days.length - 1);
  const n = BigInt(weekLast + 1);
  let week: bigint | null = null;
  for (let i = 0; i <= weekLast; i += 1) {
    const free = days[i]!.committed + extra - buffer - aside(i);
    const w = floorDiv(free * n, BigInt(i + 1));
    if (week === null || w < week) week = w;
  }
  // Never more than the daily cap allows over the same days.
  const weekMax = week === null ? 0n : week < perDay * n ? week : perDay * n;
  const weekCap = weekMax > 0n ? roundTarget(weekMax, currency) : 0n;

  let spentToday = 0n;
  for (const t of txns) if (t.date === today && isEveryday(t, currency)) spentToday += t.amount;

  const tightest = days[capIdx]!;
  const explain: ExplainLine[] = [
    ledger.openingKnown
      ? { key: 'cashInHand', amount: ledger.opening }
      : { key: 'cashEstimated', amount: extra },
    { key: 'incomeBefore', amount: sumLow(days, last) },
    { key: 'billsBefore', amount: sumFixed(days, last) },
    { key: 'buffer', amount: buffer },
    {
      key: 'tightestDay',
      amount: tightest.committed + extra - buffer - aside(capIdx),
      date: tightest.date,
      days: capIdx + 1,
    },
    { key: 'perDayCap', amount: cap ?? 0n },
    { key: 'goals', amount: goalPerDay },
  ];
  if (todayCap === 0n) explain.push({ key: 'tightUntilPayday', amount: null, date: horizonEnd });
  explain.push({ key: 'target', amount: todayCap });

  return {
    today: todayCap,
    left: todayCap - spentToday,
    week: weekCap,
    goalPerDay,
    tightestDate: tightest.date,
    horizonEnd,
    mode: variableOnly ? 'weekly' : 'daily',
    confidence: confidence.level,
    dataNeeded: confidence.dataNeeded,
    explain,
  };
}

const sumLow = (days: Ledger['days'], last: number): bigint =>
  days.slice(0, last + 1).reduce((s, d) => s + d.income.low, 0n);
const sumFixed = (days: Ledger['days'], last: number): bigint =>
  days.slice(0, last + 1).reduce((s, d) => s + d.fixed, 0n);
