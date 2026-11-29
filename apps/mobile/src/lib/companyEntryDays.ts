import { shiftDay } from '@/lib/leaveRange';

/** Same default as the server's app_config company_entry_back_days (migration 20270116150000). */
export const COMPANY_ENTRY_BACK_DAYS = 92;

/**
 * Days a company entry may be dated, so the picker never offers one the server refuses:
 * the owner is unbounded; everyone else from 92 days back to today.
 */
export function entryDayLimits(today: string, isOwner: boolean): { min?: string; max?: string } {
  return isOwner ? {} : { min: shiftDay(today, -COMPANY_ENTRY_BACK_DAYS), max: today };
}
