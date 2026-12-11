/**
 * A shared `Intl.DateTimeFormat` per (locale, options).
 *
 * Building one resolves the locale's calendar data and costs far more than
 * formatting a date with it; a list that labels every day header or row with a
 * fresh formatter pays that price per row, per render. Formatters are
 * immutable, so one per key is safe to share. The keys are the handful of
 * option shapes the screens use times the reader's locale, so the map needs no
 * eviction. A construction that throws (an unsupported locale on a stripped
 * Intl) is not cached and throws again, so callers' fallbacks still run.
 */
import { withPhoneClock } from '@/lib/dates/clock';

const formatters = new Map<string, Intl.DateTimeFormat>();

/**
 * The one way the app builds a date or time formatter for people to read. A
 * formatter that shows an hour follows the phone's 12/24-hour setting unless the
 * caller pins `hour12`/`hourCycle` (see `dates/clock`). Machine keys (an ISO day
 * via 'en-CA') do not come through here.
 */
export function dateTimeFormat(
  locale: string | undefined,
  requested: Intl.DateTimeFormatOptions = {},
): Intl.DateTimeFormat {
  const options = withPhoneClock(requested);
  const key = `${locale ?? ''}|${JSON.stringify(options)}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    // A region the engine has no data for (ar-IN) must not drop the language: ar, not English.
    let use = locale;
    try {
      if (locale && Intl.DateTimeFormat.supportedLocalesOf([locale]).length === 0)
        use = locale.split('-')[0]!;
    } catch {
      // A malformed tag: let the constructor below throw as it always did.
    }
    formatter = new Intl.DateTimeFormat(use, options);
    formatters.set(key, formatter);
  }
  return formatter;
}
