/**
 * The one short date: "Dec 5" in English, "5 Dec" where the locale says so,
 * with the year only when it is not this one. A bare `YYYY-MM-DD` is a calendar
 * day, so it is read as UTC and never slips a day with the time zone; a full
 * timestamp is read in the viewer's own zone.
 */
export function shortDate(value: string | Date, locale: string, now: Date = new Date()): string {
  const dayOnly = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
  const at = typeof value === 'string' ? new Date(dayOnly ? `${value}T00:00:00Z` : value) : value;
  if (Number.isNaN(at.getTime())) return typeof value === 'string' ? value : '';
  const timeZone = dayOnly ? 'UTC' : undefined;
  const sameYear =
    new Intl.DateTimeFormat('en', { year: 'numeric', timeZone }).format(at) ===
    new Intl.DateTimeFormat('en', { year: 'numeric' }).format(now);
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
    timeZone,
  }).format(at);
}
