import { plural, type UiStrings } from '@/i18n';

/** "Due today", "Due in 3 days" or "2 days late": the one caption every money row uses for a due date. */
export function dueCaption(locale: string, inDays: number, s: UiStrings['moneyRows']): string {
  if (inDays === 0) return s.dueToday;
  return inDays < 0 ? plural(locale, -inDays, s.daysLate) : plural(locale, inDays, s.dueIn);
}
