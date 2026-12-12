export { buildCashForecast, type CashForecast, type CashForecastInput } from './forecast';
export {
  forecastLimits,
  FORECAST_DEFAULT_DAYS,
  FORECAST_PRO_DAYS,
  type ForecastLimits,
} from './limits';
export { detectIncomeStreams, resolveStreams, incomeByDay } from './income';
export { buildLedger, bufferFor, type LedgerInput } from './ledger';
export { evaluateGoals, type GoalEvalInput } from './goals';
export { fixedCosts, goalsFromChildren, variableBaseline } from './baseline';
export { todayTarget, forecastConfidence, estimatedOpening } from './target';
export * from './types';
