/**
 * What the phone number field does with what it is given. The country is its
 * own control beside the field, so a typed or pasted "+44 7700 900123" must set
 * that control and leave only the local digits in the field, rather than show
 * the code twice or send it under the wrong country.
 */

import { dialingCodeForCountry, splitDialCode } from '@waves/core';

export function applyTypedPhone(
  text: string,
  country: string,
): { country: string; national: string } {
  if (!text.trim().startsWith('+')) return { country, national: text };
  const split = splitDialCode(text);
  // A code still being typed ("+4") or one we do not stock: keep the text so
  // the person can finish it; the Send button waits for digits only.
  if (!split) return { country, national: text };
  // +1 is the US and Canada both: keep the one already picked.
  const keep = dialingCodeForCountry(country) === split.dialCode;
  return { country: keep ? country : split.country, national: split.national };
}
