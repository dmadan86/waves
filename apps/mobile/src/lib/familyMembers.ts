/**
 * Family and couple groups: every member is a real Waves account with a phone
 * number verified by a one-time code. Nobody is added by name alone.
 *
 * Adding somebody is an invite to a phone number. When a Waves account already
 * holds that number, they see the invite in the app and accept it; otherwise the
 * invite waits for the number, and the person adding them shares the group's
 * link (WhatsApp, SMS) so they can sign up with that number and join.
 *
 * The server refuses the rest (migration 20270407090000_family_verified_members):
 * a name-only member in these groups, and any account without a verified number
 * joining one. These helpers are the app's half of the same rule, kept pure so
 * the choices are tested without rendering a screen.
 */

import { HOUSEHOLD_HOME_TYPES } from '@waves/core';

import { normaliseContactPhone } from '@/lib/phone';

/** Family ('home') and Couple: the group types whose members need a verified number. */
export function isFamilyType(type: string | null | undefined): boolean {
  return HOUSEHOLD_HOME_TYPES.includes(type ?? '');
}

/** The parts of a signed-in user this rule reads (supabase-js `User`). */
export interface PhoneHolder {
  readonly phone?: string | null;
  readonly phone_confirmed_at?: string | null;
  readonly is_anonymous?: boolean | null;
}

/** A number on the account that was proved with a code. A guest never counts. */
export function hasVerifiedPhone(user: PhoneHolder | null | undefined): boolean {
  if (!user || user.is_anonymous === true) return false;
  return Boolean(user.phone?.trim()) && Boolean(user.phone_confirmed_at);
}

/** Why a typed number cannot be invited yet. */
export enum FamilyPhoneProblem {
  Empty = 'empty',
  NeedsCountryCode = 'needs_country_code',
}

/**
 * The typed number as E.164 (`+919876543210`), read in the account's region
 * when it has no country code, or the reason it cannot be.
 */
export function normaliseFamilyPhone(
  raw: string | null | undefined,
  accountCountry?: string | null,
): { ok: true; phone: string } | { ok: false; problem: FamilyPhoneProblem } {
  if (!raw?.trim()) return { ok: false, problem: FamilyPhoneProblem.Empty };
  try {
    const phone = normaliseContactPhone(raw, accountCountry);
    if (!phone || !/^\+[1-9][0-9]{6,14}$/.test(phone)) {
      return { ok: false, problem: FamilyPhoneProblem.NeedsCountryCode };
    }
    return { ok: true, phone };
  } catch {
    return { ok: false, problem: FamilyPhoneProblem.NeedsCountryCode };
  }
}

/** What `waves_invite_family_by_phone` answers. */
export interface FamilyInviteResult {
  readonly ok: boolean;
  readonly invite_id?: string;
  readonly on_waves?: boolean;
  readonly already_member?: boolean;
  readonly already_invited?: boolean;
  readonly reason?: string;
}

/** The refusals the invite can come back with, as the keys of their sentences. */
export type FamilyInviteRefusal =
  'notFamily' | 'self' | 'coupleFull' | 'tooManyPending' | 'needsCountryCode' | 'failed';

/**
 * What the screen does next after an invite:
 * - `on_waves`: they already have Waves; they will see the invite there.
 * - `share`: nobody on Waves holds the number (or they keep it private), so
 *   offer the share sheet with the group's link.
 * - `already_member`: the number is already in the group; nothing to do.
 * - `refused`: say why.
 */
export type FamilyInviteOutcome =
  | { kind: 'on_waves'; alreadyInvited: boolean }
  | { kind: 'share'; alreadyInvited: boolean }
  | { kind: 'already_member' }
  | { kind: 'refused'; refusal: FamilyInviteRefusal };

export function inviteOutcome(result: FamilyInviteResult | null | undefined): FamilyInviteOutcome {
  if (!result?.ok) {
    switch (result?.reason) {
      case 'NOT_FAMILY':
        return { kind: 'refused', refusal: 'notFamily' };
      case 'SELF':
        return { kind: 'refused', refusal: 'self' };
      case 'COUPLE_FULL':
        return { kind: 'refused', refusal: 'coupleFull' };
      case 'TOO_MANY_PENDING':
        return { kind: 'refused', refusal: 'tooManyPending' };
      case 'PHONE_NEEDS_COUNTRY_CODE':
        return { kind: 'refused', refusal: 'needsCountryCode' };
      default:
        return { kind: 'refused', refusal: 'failed' };
    }
  }
  if (result.already_member) return { kind: 'already_member' };
  const alreadyInvited = result.already_invited === true;
  return result.on_waves ? { kind: 'on_waves', alreadyInvited } : { kind: 'share', alreadyInvited };
}

/** Which of the server's family refusals a thrown error is, if either. */
export type FamilyRefusalKind = 'needsAccount' | 'needsPhone';

export function familyRefusalKind(caught: unknown): FamilyRefusalKind | null {
  const parts = (caught ?? {}) as { code?: unknown; message?: unknown };
  const text = `${typeof parts.code === 'string' ? parts.code : ''} ${
    typeof parts.message === 'string' ? parts.message : typeof caught === 'string' ? caught : ''
  }`;
  if (/FAMILY_NEEDS_ACCOUNT/.test(text)) return 'needsAccount';
  if (/FAMILY_NEEDS_PHONE|PHONE_REQUIRED/.test(text)) return 'needsPhone';
  return null;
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

/** The text sent through the share sheet: the group, the link, and which number to use. */
export function familyShareMessage(
  template: string,
  values: { group: string; link: string; phone: string },
): string {
  return template
    .replace('{group}', values.group)
    .replace('{link}', values.link)
    .replace('{phone}', values.phone);
}

/** How many more people a couple can take: a couple is two accounts. */
export function coupleRoomLeft(liveAccounts: number, pendingInvites: number): number {
  return Math.max(0, 2 - liveAccounts - pendingInvites);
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
