/**
 * Whether a member this phone shows is a member the server has.
 *
 * A person added from this phone is drawn from the queued add until the server
 * sends its own row back. If the server refused that add, the refusal stays in
 * the queue (a refusal is not a deletion), and the row used to stay with it
 * looking like anybody else: every server action on them ("This is me", "Link
 * to a Waves user", "Remove from group") then failed, with the server's single
 * NOT_ALLOWED read as "Only an admin of this group can do this."
 */

import { RefusalReason, refusalReason } from '@waves/core';

import type { UiStrings } from '@/i18n';

export type MemberSaveState = 'saved' | 'pending' | 'refused';

interface QueueDrawnMember {
  pending?: boolean;
  refused?: { code: string; message: string } | null;
}

/** Saved on the server, still on its way, or refused by it. */
export function memberSaveState(member: QueueDrawnMember): MemberSaveState {
  if (!member.pending) return 'saved';
  return member.refused ? 'refused' : 'pending';
}

/** The server-backed actions (claim, link, role, remove) only make sense on a saved member. */
export function canActOnServer(member: QueueDrawnMember): boolean {
  return memberSaveState(member) === 'saved';
}

interface Refusal {
  code: string;
  message: string;
}

/**
 * A full couple, however it arrived: a raw RPC error keeps the database's own
 * word as the code, a refusal the sync function words itself carries it as the
 * message under VALIDATION_FAILED.
 */
function isCoupleFull(refusal: Refusal): boolean {
  return /\bCOUPLE_FULL\b/.test(`${refusal.code} ${refusal.message}`);
}

/** Why the add was refused, in the reader's words; never the raw server text. */
export function refusedAddText(refusal: Refusal, t: UiStrings): string {
  if (isCoupleFull(refusal)) return t.people.memberRefusedCoupleFull;
  return t.sync.refusal[refusalReason(refusal.code)];
}

/**
 * Whether sending the same add again could work. A couple that is full stays
 * full, and the "not allowed" family of answers does not change on a resend;
 * for those the honest action is to remove the person.
 */
export function canRetryRefusedAdd(refusal: Refusal): boolean {
  if (isCoupleFull(refusal)) return false;
  const reason = refusalReason(refusal.code);
  return reason === RefusalReason.Generic || reason === RefusalReason.Conflict;
}
