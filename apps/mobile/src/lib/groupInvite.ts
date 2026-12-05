/**
 * The pure half of "joining a group is yours to accept": what the invite card
 * and the member list decide without a component in sight, so a test can pin
 * each decision.
 *
 * Somebody who is already on Waves is added to a group as a placeholder plus an
 * invite addressed to their account. They are not a member until they Join.
 */

import type { GroupInviteState, MemberLinkForMe } from '@/data/api';
import type { UiStrings } from '@/i18n';

/** Invites (somebody added me) and link asks (an admin says "you are Renny"), apart. */
export function splitAsks(rows: readonly MemberLinkForMe[]): {
  invites: MemberLinkForMe[];
  links: MemberLinkForMe[];
} {
  return {
    invites: rows.filter((row) => row.kind === 'invite'),
    links: rows.filter((row) => row.kind !== 'invite'),
  };
}

/** "Trip", "Home", … in the reader's language; empty when the type is unknown. */
export function groupTypeLabel(type: string | null | undefined, t: UiStrings): string {
  switch (type) {
    case 'trip':
      return t.extras.typeTrip;
    case 'home':
      return t.extras.typeHome;
    case 'couple':
      return t.extras.typeCouple;
    case 'event':
      return t.extras.typeEvent;
    case 'friends':
      return t.extras.typeFriends;
    case 'company':
      return t.extras.typeCompany;
    case 'other':
      return t.extras.typeOther;
    default:
      return '';
  }
}

/** The member-list label for a placeholder: Invited · waiting, Declined, or null when it has no invite. */
export function inviteLabel(
  status: GroupInviteState['status'] | undefined,
  t: UiStrings,
): string | null {
  if (status === 'pending') return t.link.invitedWaiting;
  if (status === 'declined') return t.link.invitedDeclined;
  return null;
}

export function inviteStatusByMember(
  rows: readonly GroupInviteState[] | undefined,
): Map<string, GroupInviteState['status']> {
  return new Map((rows ?? []).map((row) => [row.member_id, row.status]));
}
