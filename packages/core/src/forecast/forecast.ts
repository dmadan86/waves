/**
 * The on-device forecast, composed: income streams -> baseline -> dated ledger
 * -> goal plans -> today's target. Pure and deterministic; one currency per run
 * (other currencies are ignored, never converted).
 */
import type { PlanTier } from '../billing/plans';
import type { CurrencyCode } from '../money/currency';
import type { PersonalChild } from '../personal/children';
import type { PersonalLoan, PersonalRecurring, PersonalTxn } from '../personal/types';
import { addPlanDays } from '../personal/plan';
import { byCodeUnit } from '../text/order';
import { fixedCosts, goalsFromChildren, variableBaseline } from './baseline';
import { evaluateGoals } from './goals';
import { detectIncomeStreams, resolveStreams } from './income';
import { buildLedger, bufferFor } from './ledger';
import { FORECAST_DEFAULT_DAYS, forecastLimits, type ForecastLimits } from './limits';
import { forecastConfidence, todayTarget } from './target';
import type {
  Baseline,
  DataNeed,
  FixedCost,
  Goal,
  GoalPlan,
  IncomeStream,
  Ledger,
  TodayTarget,
  ForecastConfidence,
} from './types';

/** How far ahead bills are collected for goal maths (the goal ledger is capped at 800 days). */
const GOAL_LOOKAHEAD_DAYS = 800;

export interface CashForecastInput {
  /** Local today, YYYY-MM-DD. */
  readonly today: string;
  readonly currency: CurrencyCode;
  readonly plan: PlanTier;
  readonly txns: readonly PersonalTxn[];
  readonly recurrings: readonly PersonalRecurring[];
  readonly children: readonly PersonalChild[];
  /** Bank loans: their instalments count as fixed costs. */
  readonly loans?: readonly PersonalLoan[];
  /** What the user declared; wins over anything detected. */
  readonly declaredStreams: readonly IncomeStream[];
  readonly goals: readonly Goal[];
  /** Optional cash in hand at the start of today. */
  readonly openingBalance: bigint | null;
  /** Ledger length; clamped to the plan's limit. Default 90. */
  readonly horizonDays?: number;
}

export interface CashForecast {
  readonly limits: ForecastLimits;
  readonly streams: readonly IncomeStream[];
  readonly baseline: Baseline;
  readonly fixed: readonly FixedCost[];
  readonly ledger: Ledger;
  readonly goals: readonly GoalPlan[];
  /** Goals beyond the plan's limit (not planned). */
  readonly goalsLocked: number;
  readonly target: TodayTarget | null;
  readonly confidence: ForecastConfidence;
  readonly dataNeeded: readonly DataNeed[];
  /** Other currencies seen and left out. */
  readonly ignoredCurrencies: readonly string[];
}

export function buildCashForecast(input: CashForecastInput): CashForecast {
  const { today, currency, plan, openingBalance } = input;
  const limits = forecastLimits(plan);
  const days = Math.max(
    1,
    Math.min(input.horizonDays ?? FORECAST_DEFAULT_DAYS, limits.maxHorizonDays),
  );

  const txns = input.txns.filter((t) => t.currency === currency);
  const recurrings = input.recurrings.filter((r) => r.currency === currency);
  const seen = new Set<string>([
    ...input.txns.map((t) => t.currency),
    ...input.recurrings.map((r) => r.currency),
    ...input.children.map((c) => c.currency),
    ...input.declaredStreams.map((s) => s.currency),
    ...input.goals.map((g) => g.currency),
  ]);
  seen.delete(currency);

  const streams = resolveStreams(
    input.declaredStreams.filter((s) => s.currency === currency),
    detectIncomeStreams(txns, recurrings, today, currency),
  );
  const baseline = variableBaseline(txns, today, currency);

  const all = [
    ...input.goals.filter((g) => g.currency === currency),
    ...goalsFromChildren(input.children, currency),
  ].sort(
    (a, b) =>
      byCodeUnit(a.dueDate, b.dueDate) ||
      (a.priority ?? Infinity) - (b.priority ?? Infinity) ||
      byCodeUnit(a.id, b.id),
  );
  const kept = limits.maxGoals === null ? all : all.slice(0, limits.maxGoals);

  // Bills run well past the shown horizon so a goal due later (or a moved date) still sees them.
  const fixedAll = fixedCosts(
    recurrings,
    input.children,
    txns,
    today,
    GOAL_LOOKAHEAD_DAYS,
    currency,
    new Set(kept.map((g) => g.id)),
    input.loans,
  );
  const lastShown = addPlanDays(today, days - 1);
  const fixed = fixedAll.filter((f) => f.date <= lastShown);
  const ledgerInput = {
    today,
    days,
    streams,
    fixed: fixedAll,
    variablePerDay: baseline.variablePerDay,
    openingBalance,
  };
  const ledger = buildLedger({ ...ledgerInput, fixed });
  const buffer = bufferFor(ledger);
  const goals =
    streams.length === 0
      ? []
      : evaluateGoals({ today, currency, goals: kept, ledgerInput, baseline });

  const read = forecastConfidence(streams, baseline, openingBalance !== null);
  const target = todayTarget({
    today,
    currency,
    txns,
    streams,
    ledger,
    buffer,
    goals,
    confidence: read,
  });
  return {
    limits,
    streams,
    baseline,
    fixed,
    ledger,
    goals,
    goalsLocked: all.length - kept.length,
    target,
    confidence: read.level,
    dataNeeded: read.dataNeeded,
    ignoredCurrencies: [...seen].sort(byCodeUnit),
  };
}
