/**
 * Whether the phone shows the time on a 24-hour clock (Settings → Date & time),
 * or null when it cannot say.
 *
 * The locale alone does not decide this: an en-IN phone can be set to 24-hour
 * and an en-GB one to 12-hour. Every formatter that shows an hour reads this
 * (through `dateTimeFormat`), so "9:05 pm" or "21:05" follows the phone.
 *
 * Read lazily and defensively: tests mock `expo-localization` without
 * `getCalendars`, and an older native module may not report the clock. Cached
 * for a short while, because formatters run per row and the setting rarely
 * changes; a change shows within the minute.
 */

import * as Localization from 'expo-localization';

const TTL_MS = 30_000;
let cached: { at: number; value: boolean | null } | null = null;
let override: boolean | null | undefined;

export function phoneUses24HourClock(): boolean | null {
  if (override !== undefined) return override;
  const now = Date.now();
  if (cached && now - cached.at < TTL_MS) return cached.value;
  let value: boolean | null = null;
  try {
    const calendar = Localization.getCalendars?.()[0] as { uses24hourClock?: unknown } | undefined;
    value = typeof calendar?.uses24hourClock === 'boolean' ? calendar.uses24hourClock : null;
  } catch {
    value = null;
  }
  cached = { at: now, value };
  return value;
}

/** Tests only: pin the clock (undefined goes back to reading the phone). */
export function setPhoneClockForTests(value: boolean | null | undefined): void {
  override = value;
  cached = null;
}

/**
 * `options` with the phone's hour cycle added when it shows an hour and the
 * caller did not pick a cycle itself. Options without an hour come back as is.
 */
export function withPhoneClock(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormatOptions {
  const showsHour = options.hour !== undefined || options.timeStyle !== undefined;
  if (!showsHour || options.hour12 !== undefined || options.hourCycle !== undefined) return options;
  const h24 = phoneUses24HourClock();
  return h24 === null ? options : { ...options, hourCycle: h24 ? 'h23' : 'h12' };
}
