/**
 * Family ('home') and Couple groups: every member is a real Waves account with
 * a phone number verified by a code. Nobody is added by name alone.
 *
 * Adding somebody is an invite to a phone number. When a Waves account already
 * holds that number, they see the invite in the app and accept it; otherwise the
 * invite waits for the number, and the person adding them shares the group's
 * link so they can sign up with that number and join.
 *
 * The server refuses the rest (migration 20270408090000_family_verified_members):
 * a name-only member in these groups, an account without a verified number
 * joining or claiming a place, and turning a group into one of these while it
 * still has placeholders or unverified members. This is the apps' half of the
 * same rule, shared by mobile and web, and pure so it is tested once here.
 */

import { normalisePhoneInRegion } from '../auth/identity';
import { HOUSEHOLD_HOME_TYPES } from './household';

/** Family ('home') and Couple: the group types whose members need a verified number. */
export function isFamilyType(type: string | null | undefined): boolean {
  return HOUSEHOLD_HOME_TYPES.includes(type ?? '');
}

/**
 * Which ways of adding somebody a group offers.
 *
 * - `byName`: type a name in and it becomes a placeholder (ADR-006).
 * - `fromGroup`: copy the names from another of your groups (placeholders too).
 * - `byPhone`: invite a phone number; they join with their own account.
 */
export interface FamilyAddOptions {
  readonly byName: boolean;
  readonly fromGroup: boolean;
  readonly byPhone: boolean;
}

export function addOptionsFor(type: string | null | undefined): FamilyAddOptions {
  const family = isFamilyType(type);
  return { byName: !family, fromGroup: !family, byPhone: family };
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

export type FamilyPhoneRead =
  { ok: true; phone: string } | { ok: false; problem: FamilyPhoneProblem };

/**
 * The typed number as E.164 (`+919876543210`). A number without a country code
 * is read with `dialCode` (the caller's region, `+91`), never guessed when
 * there is none. Each app decides which region that is.
 */
export function readFamilyPhone(
  raw: string | null | undefined,
  dialCode: string | null,
): FamilyPhoneRead {
  if (!raw?.trim()) return { ok: false, problem: FamilyPhoneProblem.Empty };
  try {
    const phone = normalisePhoneInRegion(raw.trim(), dialCode);
    if (!/^\+[1-9][0-9]{6,14}$/.test(phone)) {
      return { ok: false, problem: FamilyPhoneProblem.NeedsCountryCode };
    }
    return { ok: true, phone };
  } catch {
    return { ok: false, problem: FamilyPhoneProblem.NeedsCountryCode };
  }
}

/** What `waves_invite_family_by_phone` answers. */
export interface FamilyInviteAnswer {
  readonly ok: boolean;
  readonly invite_id?: string | null;
  readonly on_waves?: boolean;
  readonly already_member?: boolean;
  readonly already_invited?: boolean;
  readonly reason?: string;
}

/** The refusals an invite can come back with, as the keys of their sentences. */
export type FamilyInviteRefusal =
  'notFamily' | 'self' | 'coupleFull' | 'tooManyPending' | 'needsCountryCode' | 'failed';

/**
 * What the screen does next after an invite:
 * - `on_waves`: they already have Waves; they will see the invite there.
 * - `share`: nobody findable on Waves holds the number, so offer the group link.
 * - `already_member`: the number is already in the group; nothing to do.
 * - `refused`: say why.
 */
export type FamilyInviteOutcome =
  | { kind: 'on_waves'; alreadyInvited: boolean }
  | { kind: 'share'; alreadyInvited: boolean }
  | { kind: 'already_member' }
  | { kind: 'refused'; refusal: FamilyInviteRefusal };

const REFUSALS: Record<string, FamilyInviteRefusal> = {
  NOT_FAMILY: 'notFamily',
  SELF: 'self',
  COUPLE_FULL: 'coupleFull',
  TOO_MANY_PENDING: 'tooManyPending',
  PHONE_NEEDS_COUNTRY_CODE: 'needsCountryCode',
};

export function inviteOutcome(result: FamilyInviteAnswer | null | undefined): FamilyInviteOutcome {
  if (!result?.ok) {
    return { kind: 'refused', refusal: REFUSALS[result?.reason ?? ''] ?? 'failed' };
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

/** The text sent with the group link: the group, the link, and which number to use. */
export function familyShareMessage(
  template: string,
  values: { group: string; link: string; phone: string },
): string {
  return template
    .replace('{group}', values.group)
    .replace('{link}', values.link)
    .replace('{phone}', values.phone);
}

/** How many more people a couple can take: two accounts, and a waiting invite holds a place. */
export function coupleRoomLeft(liveAccounts: number, pendingInvites: number): number {
  return Math.max(0, 2 - liveAccounts - pendingInvites);
}

/** The shape of a member the type-change check reads. */
export interface FamilyMemberLike {
  readonly profile_id: string | null;
  readonly ghost_name?: string | null;
  readonly left_at?: string | null;
  readonly removed_at?: string | null;
  readonly merged_into_member_id?: string | null;
}

/**
 * The placeholders (names with no account) that stop a group becoming a Family
 * or Couple, by name. The server checks the same live, unmerged rows.
 */
export function placeholderBlockers(members: readonly FamilyMemberLike[]): string[] {
  return members
    .filter(
      (member) =>
        !member.profile_id &&
        !member.left_at &&
        !member.removed_at &&
        !member.merged_into_member_id,
    )
    .map((member) => member.ghost_name?.trim() || '')
    .filter(Boolean);
}

/** Changing into Family or Couple from another type: the only move the server checks. */
export function becomesFamily(
  from: string | null | undefined,
  to: string | null | undefined,
): boolean {
  return isFamilyType(to) && !isFamilyType(from);
}
