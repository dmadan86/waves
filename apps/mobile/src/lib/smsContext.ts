import type { SmsParseContext } from '@waves/core';

/**
 * What the SMS and paste parsers need to know about where the user is: their
 * account country. The parser derives the currency (when a message names none)
 * and the date order from it; India stays rupees and day-first, the US reads
 * month-first. `UK` is read as `GB`.
 */
export function smsParseContext(countryCode?: string | null): SmsParseContext {
  const country = (countryCode ?? '').trim().toUpperCase();
  return { region: country === 'UK' ? 'GB' : country || null };
}
