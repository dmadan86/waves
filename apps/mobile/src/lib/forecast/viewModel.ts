/**
 * Forecast for the screens: the engine's CashForecast mapped to plain rows, no React and no
 * strings (the screens word and format them). Everything here is derived on open, never stored.
 */

import type { CashForecast, DataNeed, Goal, GoalPlan, GoalStatus, Lever } from '@waves/core';

export interface GoalRow {
  readonly id: string;
  readonly name: string;
  readonly icon: string | null;
  readonly status: GoalStatus;
  readonly target: bigint;
  readonly dueDate: string;
  readonly saved: bigint;
  /** 0..1, for the ring. */
  readonly progress: number;
  readonly perMonth: bigint;
  readonly perDay: bigint;
  /** Only when tight or short; wording is "Short by X". */
  readonly shortBy: bigint;
  readonly levers: readonly Lever[];
  readonly unclosedPerMonth: bigint;
  readonly explain: readonly string[];
  /** A mirror of a child's save plan: edited in Kids, not here. */
  readonly fromKid: boolean;
}

export type Ask =
  | { readonly kind: 'income' }
  | { readonly kind: 'history'; readonly weeks: number }
  | { readonly kind: 'cash' };

export interface ChartPoint {
  readonly date: string;
  readonly low: number;
  readonly expected: number;
}

export interface ForecastView {
  readonly target: {
    readonly today: bigint;
    readonly left: bigint;
    readonly week: bigint;
    readonly over: boolean;
    readonly confidence: 'high' | 'medium' | 'low';
  } | null;
  readonly goals: readonly GoalRow[];
  readonly goalsLocked: number;
  readonly asks: readonly Ask[];
  readonly chart: {
    readonly points: readonly ChartPoint[];
    readonly lowest: { readonly date: string; readonly low: bigint };
    readonly openingKnown: boolean;
  } | null;
}

export function homeNeeds(asks: readonly Ask[]): { income: boolean; historyWeeks: number | null } {
  return {
    income: asks.some((ask) => ask.kind === 'income'),
    historyWeeks:
      asks.find((ask): ask is Extract<Ask, { kind: 'history' }> => ask.kind === 'history')?.weeks ??
      null,
  };
}

const STATUS_ORDER: Record<GoalStatus, number> = { short: 0, tight: 1, onTrack: 2, done: 3 };

/** The engine's data needs as friendly asks: income first, then history, then optional cash. */
export function asksFrom(needs: readonly DataNeed[]): Ask[] {
  const order = { income: 0, history: 1, cash: 2 } as const;
  return [...needs].sort((a, b) => order[a.kind] - order[b.kind]).map((n) => ({ ...n }));
}

function rowOf(plan: GoalPlan, goal: Goal | undefined): GoalRow | null {
  if (!goal) return null;
  const progress =
    goal.target > 0n
      ? Math.max(0, Math.min(1, Number((goal.saved * 1000n) / goal.target) / 1000))
      : 0;
  return {
    id: plan.goalId,
    name: goal.name,
    icon: goal.icon ?? null,
    status: plan.status,
    target: goal.target,
    dueDate: goal.dueDate,
    saved: goal.saved,
    progress,
    perMonth: plan.perMonth,
    perDay: plan.perDay,
    shortBy: plan.status === 'tight' || plan.status === 'short' ? plan.shortBy : 0n,
    levers: plan.levers,
    unclosedPerMonth: plan.unclosedPerMonth,
    explain: plan.explain,
    fromKid: goal.id.startsWith('child:'),
  };
}

/** Number for drawing only; never fed back into money maths. */
const drawn = (minor: bigint): number => Number(minor);

export function buildForecastView(
  forecast: CashForecast,
  /** Every goal the engine could have planned: declared plus the kids' save plans. */
  allGoals: readonly Goal[],
): ForecastView {
  const byId = new Map(allGoals.map((g) => [g.id, g]));
  const goals = forecast.goals
    .map((p) => rowOf(p, byId.get(p.goalId)))
    .filter((r): r is GoalRow => r !== null)
    .sort(
      (a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || (a.dueDate < b.dueDate ? -1 : 1),
    );
  const t = forecast.target;
  const days = forecast.ledger.days;
  return {
    target: t
      ? {
          today: t.today,
          left: t.left,
          week: t.week,
          over: t.left < 0n,
          confidence: t.confidence,
        }
      : null,
    goals,
    goalsLocked: forecast.goalsLocked,
    asks: asksFrom(forecast.dataNeeded),
    chart:
      days.length > 1 && forecast.streams.length > 0
        ? {
            points: days.map((d) => ({
              date: d.date,
              low: drawn(d.low),
              expected: drawn(d.expected),
            })),
            lowest: { date: forecast.ledger.tightest.date, low: forecast.ledger.tightest.low },
            openingKnown: forecast.ledger.openingKnown,
          }
        : null,
  };
}

/** The Home card: the target, and the goal that most needs a look (else the first). */
export function homeSummary(view: ForecastView): {
  today: bigint | null;
  goal: { name: string; status: GoalStatus } | null;
} {
  const first = view.goals.find((g) => g.status !== 'done') ?? view.goals[0];
  return {
    today: view.target?.today ?? null,
    goal: first ? { name: first.name, status: first.status } : null,
  };
}
