/**
 * Family and couple groups: every member is a real Waves account with a phone
 * number verified by a code. Nobody is added by name alone.
 *
 * The shared rule (which groups, the invite outcome, the refusal codes, the
 * couple cap) lives in `@waves/core` (group/familyMembers) and is tested there;
 * the web uses the same one. This file keeps the phone's own parts: reading a
 * number in the account or device region, the refusal sentence, and the lock on
 * changing a number.
 */

import { familyRefusalKind, readFamilyPhone, type FamilyPhoneRead } from '@waves/core';

import { regionDialCode } from '@/lib/phone';

export {
  coupleRoomLeft,
  familyRefusalKind,
  familyShareMessage,
  FamilyPhoneProblem,
  hasVerifiedPhone,
  inviteOutcome,
  isFamilyType,
  type FamilyInviteOutcome,
  type FamilyInviteRefusal,
  type FamilyRefusalKind,
  type PhoneHolder,
} from '@waves/core';

/**
 * The typed number as E.164 (`+919876543210`), read in the account's region
 * (or the device's) when it has no country code, or the reason it cannot be.
 */
export function normaliseFamilyPhone(
  raw: string | null | undefined,
  accountCountry?: string | null,
): FamilyPhoneRead {
  return readFamilyPhone(raw, regionDialCode(accountCountry));
}

/** The sentence for a family refusal, or null when the error is something else. */
export function familyRefusalText(
  caught: unknown,
  strings: { readonly refusalNeedsAccount: string; readonly refusalNeedsPhone: string },
): string | null {
  const kind = familyRefusalKind(caught);
  if (kind === 'needsAccount') return strings.refusalNeedsAccount;
  if (kind === 'needsPhone') return strings.refusalNeedsPhone;
  return null;
}

/**
 * When the phone number can be changed: a week after it was confirmed, the
 * same lock as unlinking, so a stolen unlocked phone cannot swap the owner's
 * number out in one sitting. Epoch ms; 0 when there is no confirmation date.
 */
export const PHONE_CHANGE_LOCK_MS = 7 * 24 * 60 * 60 * 1000;

export function phoneChangeOpensAt(confirmedAt: string | null | undefined): number {
  const at = Date.parse(confirmedAt ?? '');
  return Number.isNaN(at) ? 0 : at + PHONE_CHANGE_LOCK_MS;
}
