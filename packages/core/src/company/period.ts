/** The date ranges a company statement or summary can be cut to. */

import { monthRange } from '../personal/compute';
import { addDays } from '../trip/timeline';

export type CompanyPeriod = 'month' | 'last' | 'all';

/** Inclusive yyyy-mm-dd bounds for a period, relative to `today` (yyyy-mm-dd). */
export function companyPeriodRange(
  period: CompanyPeriod,
  today: string,
): { from: string; to: string } {
  if (period === 'all') return { from: '0000-01-01', to: '9999-12-31' };
  const target = period === 'month' ? today.slice(0, 7) : addDays(`${today.slice(0, 7)}-01`, -1);
  return monthRange(target.slice(0, 7))!;
}
