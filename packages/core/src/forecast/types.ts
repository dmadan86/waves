/**
 * Shared shapes for the on-device forecast. Pure data: bigint minor units, local
 * YYYY-MM-DD dates, one currency per run (no FX). Nothing here reads a clock.
 */
import type { CurrencyCode } from '../money/currency';
import type { Cadence } from '../personal/types';

// ───────────────────────────────────────────────────────────── income ──

/**
 * fixed: salary (any cadence); periodic: every N months (quarterly pay, bonus);
 * rental: fixed dates until a lease end; daily: wages per working day;
 * irregular: business income learned from history.
 */
export type IncomeShape = 'fixed' | 'periodic' | 'rental' | 'daily' | 'irregular';

export interface IncomeStream {
  readonly id: string;
  readonly name: string;
  readonly shape: IncomeShape;
  readonly currency: CurrencyCode;
  /** Per payment (fixed/periodic/rental) or per working day (daily). */
  readonly amount: bigint | null;
  /** fixed/periodic/rental schedule; `interval` is in cadence units (periodic: months). */
  readonly cadence: Cadence;
  readonly interval: number;
  readonly secondDay: number | null;
  /** Any date a payment lands on (past or future); the schedule steps from it. */
  readonly anchorDate: string | null;
  /** Lease or contract end. Conservative income stops after it. */
  readonly endDate: string | null;
  /** daily: working weekdays, 0 = Monday … 6 = Sunday. */
  readonly workDays: readonly number[];
  /** Conservative figure: per WEEK for daily, per MONTH for irregular. */
  readonly low: bigint | null;
  /** Expected figure, same period as `low`. */
  readonly expected: bigint | null;
  readonly source: 'declared' | 'detected' | 'rule';
}

/** Income landing on one day, per band. */
export interface BandAmount {
  readonly low: bigint;
  readonly expected: bigint;
}

// ───────────────────────────────────────────────────────────── costs ──

export interface FixedCost {
  readonly id: string;
  readonly label: string;
  /** YYYY-MM-DD it leaves the account (overdue items are dated today). */
  readonly date: string;
  readonly amount: bigint;
  readonly source: 'recurring' | 'child' | 'loan';
  readonly category: string | null;
}

export interface VariableLine {
  /** null = uncategorised ("Other"). */
  readonly category: string | null;
  /** Trimmed-mean weekly spend over the lookback, one-offs removed. */
  readonly weekly: bigint;
  /** 25th percentile of the weekly totals: the least this category has needed. */
  readonly floorWeekly: bigint;
  readonly essential: boolean;
}

export interface Baseline {
  readonly lines: readonly VariableLine[];
  /** Σ weekly, as per-day (weekly / 7, truncating). */
  readonly variablePerDay: bigint;
  /** Whole weeks of history the lookback saw any entry in (0..N). */
  readonly weeksWithData: number;
  /** Lookback length used. */
  readonly lookbackWeeks: number;
}

// ───────────────────────────────────────────────────────────── ledger ──

export interface LedgerDay {
  readonly date: string;
  readonly income: BandAmount;
  /** Fixed costs leaving this day. */
  readonly fixed: bigint;
  /** Variable baseline assumed per day (expected band; conservative adds 10%). */
  readonly variable: bigint;
  /** Running balance, conservative band (low income, variable + 10%). */
  readonly low: bigint;
  /** Running balance, expected band. */
  readonly expected: bigint;
  /** Running balance with conservative income, fixed costs, NO variable spending:
   *  what is still free to spend. Drives today's target. */
  readonly committed: bigint;
}

export interface Ledger {
  readonly days: readonly LedgerDay[];
  /** Opening balance used (0 when unknown: balances are then net change). */
  readonly opening: bigint;
  readonly openingKnown: boolean;
  /** Day with the lowest conservative balance. */
  readonly tightest: { readonly date: string; readonly low: bigint; readonly expected: bigint };
}

// ───────────────────────────────────────────────────────────── goals ──

export interface Goal {
  readonly id: string;
  readonly name: string;
  readonly currency: CurrencyCode;
  readonly target: bigint;
  /** YYYY-MM-DD. */
  readonly dueDate: string;
  /** Put-aside so far. */
  readonly saved: bigint;
  /** First day to put money aside; null = today. */
  readonly startFrom: string | null;
  /** Ties on due date go to the lower number. */
  readonly priority: number | null;
  /** A chip key or Ionicons name chosen in the UI; the engine ignores it. */
  readonly icon?: string;
}

export type GoalStatus = 'done' | 'onTrack' | 'tight' | 'short';

export interface TrimItem {
  readonly category: string | null;
  /** Monthly baseline now, and after the trim. */
  readonly from: bigint;
  readonly to: bigint;
  readonly saves: bigint;
}

export type Lever =
  | {
      readonly kind: 'trim';
      readonly items: readonly TrimItem[];
      /** Σ saves, per month. */
      readonly savesPerMonth: bigint;
      /** Monthly gap still open after the trims (0 = closed). */
      readonly remainderPerMonth: bigint;
      readonly explain: readonly string[];
    }
  | {
      readonly kind: 'moveDate';
      readonly newDate: string;
      readonly extraMonths: number;
      readonly requiredPerMonth: bigint;
      readonly explain: readonly string[];
    }
  | {
      readonly kind: 'lowerTarget';
      readonly newTarget: bigint;
      readonly explain: readonly string[];
    };

export interface GoalPlan {
  readonly goalId: string;
  readonly remaining: bigint;
  readonly daysLeft: number;
  /** ceil(remaining / periods). Months/weeks are whole, min 1. */
  readonly perMonth: bigint;
  readonly perWeek: bigint;
  readonly perDay: bigint;
  readonly status: GoalStatus;
  /** "Short by": conservative gap for tight, expected gap for short, else 0. */
  readonly shortBy: bigint;
  readonly levers: readonly Lever[];
  /** Left over after the trim lever at its caps, per month (the "Short by" a UI may quote). */
  readonly unclosedPerMonth: bigint;
  readonly explain: readonly string[];
}

// ─────────────────────────────────────────────────────────── target ──

export type DataNeed =
  | { readonly kind: 'income' }
  | { readonly kind: 'history'; readonly weeks: number }
  | { readonly kind: 'cash' };

export type ForecastConfidence = 'high' | 'medium' | 'low';

export interface TodayTarget {
  /** What may be spent today, rounded down; 0 when the cash cannot support more. */
  readonly today: bigint;
  /** today − spent so far today (can be negative: a little over). */
  readonly left: bigint;
  /** Target for the rest of this week (Mon–Sun), same method. */
  readonly week: bigint;
  /** Goal contributions already taken out of `today`, per day. */
  readonly goalPerDay: bigint;
  /** The day that sets the cap. */
  readonly tightestDate: string;
  /** Last day of the stretch the cap protects (day before next payday). */
  readonly horizonEnd: string;
  readonly mode: 'daily' | 'weekly';
  readonly confidence: ForecastConfidence;
  readonly dataNeeded: readonly DataNeed[];
  /** The lines of maths a UI can show under "How is this worked out?". */
  readonly explain: readonly ExplainLine[];
}

/** One line of maths; the UI words `key` and formats `amount`. */
export interface ExplainLine {
  readonly key:
    | 'cashInHand'
    | 'cashEstimated'
    | 'incomeBefore'
    | 'billsBefore'
    | 'buffer'
    | 'tightestDay'
    | 'perDayCap'
    | 'goals'
    | 'target'
    | 'tightUntilPayday';
  readonly amount: bigint | null;
  readonly date?: string;
  readonly days?: number;
}
