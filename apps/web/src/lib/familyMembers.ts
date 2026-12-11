/**
 * Family ('home') and Couple groups take only real Waves accounts with a
 * verified phone number. The rule itself (which groups, which ways to add,
 * invite outcomes, refusal codes, the couple cap, type-change blockers) is in
 * `@waves/core` and shared with the phone. The web's own part is which region a
 * bare number is read in: the account's country, and nothing else, since a
 * browser's locale is not where its reader's friends live.
 */

import { dialingCodeForCountry, readFamilyPhone, type FamilyPhoneRead } from '@waves/core';

/** The typed number as E.164, read in the account country when it has no country code. */
export function normaliseFamilyPhone(
  raw: string | null | undefined,
  accountCountry: string | null | undefined,
): FamilyPhoneRead {
  return readFamilyPhone(raw, dialingCodeForCountry(accountCountry ?? null));
}
