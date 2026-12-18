const EN_SUFFIX: Record<string, string> = { one: 'st', two: 'nd', few: 'rd', other: 'th' };

/** "1st" in English; other languages put the day in their own phrase, so a bare number. */
export function ordinalDay(day: number, locale: string): string {
  if (!locale.startsWith('en')) return String(day);
  return `${day}${EN_SUFFIX[new Intl.PluralRules('en', { type: 'ordinal' }).select(day)] ?? 'th'}`;
}
