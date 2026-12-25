import { weekStartFromTable } from '@waves/core';

/** First day of the week for a locale/region as 0 = Sunday .. 6 = Saturday. */
export function firstWeekday(locale: string, country: string | null): number {
  const tag = /[-_][A-Za-z]{2}\b/.test(locale) || !country ? locale : `${locale}-${country}`;
  try {
    const loc = new Intl.Locale(tag) as Intl.Locale & {
      getWeekInfo?: () => { firstDay: number };
      weekInfo?: { firstDay: number };
    };
    const first = (loc.getWeekInfo?.() ?? loc.weekInfo)?.firstDay;
    if (first) return first % 7; // Intl: 1 = Monday .. 7 = Sunday
  } catch {
    // fall through to the table
  }
  const region = (/[-_]([A-Za-z]{2})\b/.exec(tag)?.[1] ?? country ?? '').toUpperCase();
  return weekStartFromTable(region);
}
