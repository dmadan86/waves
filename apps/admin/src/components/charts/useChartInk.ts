import { AXIS, type ChartInk } from './palette';

/** The console is always light (owner's call, Dec 2026), so charts draw light chrome. */
export function useChartInk(): ChartInk {
  return AXIS.light;
}
