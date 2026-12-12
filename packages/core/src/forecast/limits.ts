import { PlanTier } from '../billing/plans';

export interface ForecastLimits {
  /** Goals that get a plan; null = unlimited. */
  readonly maxGoals: number | null;
  /** Longest ledger horizon in days. */
  readonly maxHorizonDays: number;
  /** Couple/Family pooled forecast. */
  readonly pooling: boolean;
}

export const FORECAST_DEFAULT_DAYS = 90;
export const FORECAST_PRO_DAYS = 365;

/** The one place that decides what Free and Pro get. Today's target is on for both. */
export function forecastLimits(plan: PlanTier): ForecastLimits {
  return plan === PlanTier.Pro
    ? { maxGoals: null, maxHorizonDays: FORECAST_PRO_DAYS, pooling: true }
    : { maxGoals: 2, maxHorizonDays: FORECAST_DEFAULT_DAYS, pooling: false };
}
