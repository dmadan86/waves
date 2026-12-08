/**
 * A share never lands on someone who has left the group.
 *
 * A phone whose mirror is behind a removal can still send a bill that includes
 * the person. Both write paths (`/sync` and `expense-write`) work out the shares
 * through here: equal and weighted splits are re-split among who remains, typed
 * splits are refused (SPLIT_MEMBER_REMOVED) only when the leaver would carry
 * money, and a bill the person made BEFORE they left keeps its shares (the
 * departed re-split, with its notice and undo, is what moves those).
 */
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

import { computeShares, dropRemovedParticipants, type ShareMap, type SplitParams } from './core.js';
import { HttpError } from './auth.ts';

const LEFT_MESSAGE = 'Someone in this split has left the group. Re-check the split.';

export interface ReconcileInput {
  groupId: string;
  /** The bill being edited, if any: a leaver who already holds a share on it keeps it. */
  expenseId?: string | null;
  amount: bigint;
  currency: string;
  params: SplitParams;
  participants: string[];
  seed: string;
  /** When the person made the bill; a queued write can be old. Absent = now. */
  createdAt?: string | null;
}

export interface Reconciled {
  shares: ShareMap;
  params: SplitParams;
  participants: string[];
  /** Everyone taken off the split. */
  dropped: string[];
  /** The ones who would have carried money, with the name to show. */
  moved: { id: string; name: string; profileId: string | null }[];
}

interface MemberRow {
  id: string;
  left_at: string | null;
  removed_at: string | null;
  profile_id: string | null;
  ghost_name: string | null;
  profiles: { display_name: string | null } | { display_name: string | null }[] | null;
}

async function removedBeforeBill(
  service: SupabaseClient,
  input: ReconcileInput,
): Promise<Map<string, { name: string; profileId: string | null }>> {
  if (input.participants.length === 0) return new Map();
  const { data, error } = await service
    .from('group_members')
    .select('id, left_at, removed_at, profile_id, ghost_name, profiles!profile_id(display_name)')
    .eq('group_id', input.groupId)
    .in('id', input.participants)
    .or('left_at.not.is.null,removed_at.not.is.null');
  if (error) throw new HttpError(500, 'INTERNAL', error.message);

  // The bill's own clock, never later than now: a phone cannot claim a future.
  const asked = input.createdAt ? Date.parse(input.createdAt) : NaN;
  const madeAt = Number.isNaN(asked) ? Date.now() : Math.min(asked, Date.now());
  const gone = new Map<string, { name: string; profileId: string | null }>();
  for (const row of (data ?? []) as MemberRow[]) {
    const left = [row.left_at, row.removed_at]
      .filter((value): value is string => Boolean(value))
      .map((value) => Date.parse(value));
    if (Math.min(...left) > madeAt) continue; // left after this bill was made
    const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
    gone.set(row.id, {
      name: profile?.display_name ?? row.ghost_name ?? 'Someone',
      profileId: row.profile_id,
    });
  }
  if (gone.size === 0 || !input.expenseId) return gone;

  const { data: head, error: headError } = await service
    .from('expenses')
    .select('current_version_id')
    .eq('id', input.expenseId)
    .maybeSingle();
  // As the neighbouring reads: a failed read must not pass for "holds no share".
  if (headError) throw new HttpError(500, 'INTERNAL', headError.message);
  const versionId = (head as { current_version_id?: string } | null)?.current_version_id;
  if (!versionId) return gone;
  const { data: held, error: heldError } = await service
    .from('expense_shares')
    .select('member_id')
    .eq('expense_version_id', versionId);
  if (heldError) throw new HttpError(500, 'INTERNAL', heldError.message);
  for (const row of (held ?? []) as { member_id: string }[]) gone.delete(row.member_id);
  return gone;
}

/** Shares for the split, with nobody who has left on it. Throws a SplitError for a broken split, an HttpError for a leaver it cannot move. */
export async function reconcileShares(
  service: SupabaseClient,
  input: ReconcileInput,
): Promise<Reconciled> {
  const compute = (params: SplitParams, participants: string[]): ShareMap =>
    computeShares({
      amount: input.amount,
      currency: input.currency,
      params,
      participants,
      seed: input.seed,
    });
  const asSent = compute(input.params, input.participants);
  const unchanged: Reconciled = {
    shares: asSent,
    params: input.params,
    participants: input.participants,
    dropped: [],
    moved: [],
  };

  const gone = await removedBeforeBill(service, input);
  if (gone.size === 0) return unchanged;
  const outcome = dropRemovedParticipants(
    input.params,
    input.participants,
    new Set(gone.keys()),
    asSent,
  );
  if (outcome.status === 'unchanged') return unchanged;
  if (outcome.status === 'recheck') throw new HttpError(409, 'SPLIT_MEMBER_REMOVED', LEFT_MESSAGE);

  let shares: ShareMap;
  try {
    shares = compute(outcome.params, outcome.participants);
  } catch {
    // Only the leaver had any weight: nothing is left to split among.
    throw new HttpError(409, 'SPLIT_MEMBER_REMOVED', LEFT_MESSAGE);
  }
  // Typed amounts: taking a leaver off must leave everyone else's share exactly
  // as the person saw it (a percent split can round differently otherwise).
  if (outcome.params.kind !== 'equal' && outcome.params.kind !== 'shares') {
    for (const id of outcome.participants) {
      if (shares.get(id) !== asSent.get(id)) {
        throw new HttpError(409, 'SPLIT_MEMBER_REMOVED', LEFT_MESSAGE);
      }
    }
  }
  return {
    shares,
    params: outcome.params,
    participants: outcome.participants,
    dropped: outcome.dropped,
    moved: outcome.dropped
      .filter((id) => (asSent.get(id) ?? 0n) !== 0n)
      .map((id) => ({
        id,
        name: gone.get(id)?.name ?? 'Someone',
        profileId: gone.get(id)?.profileId ?? null,
      })),
  };
}

/**
 * Reconcile, then write. A removal can land between the read and the write
 * (the database refuses with MEMBER_REMOVED); the removed set is read again
 * and the write tried once more before it counts as a refusal.
 */
export async function applyReconciled<D>(
  service: SupabaseClient,
  input: ReconcileInput,
  write: (
    resolved: Reconciled,
  ) => PromiseLike<{ data: D | null; error: { message: string } | null }>,
): Promise<{ data: D | null; error: { message: string } | null; resolved: Reconciled }> {
  for (let attempt = 0; ; attempt++) {
    const resolved = await reconcileShares(service, input);
    const out = await write(resolved);
    if (out.error && attempt === 0 && /^MEMBER_REMOVED\b/.test(out.error.message)) continue;
    return { ...out, resolved };
  }
}

/** The group's history says who was left off a bill made after they left. Best effort: it must never fail the write. */
export async function noteLeftOut(
  service: SupabaseClient,
  note: {
    groupId: string;
    actorMemberId: string;
    expenseId: string;
    description: string;
    moved: { id: string; name: string; profileId: string | null }[];
  },
): Promise<void> {
  if (note.moved.length === 0) return;
  try {
    await service.from('activity_log').insert({
      group_id: note.groupId,
      actor_member_id: note.actorMemberId,
      verb: 'left_out',
      object_type: 'expense',
      object_id: note.expenseId,
      payload: {
        description: note.description,
        names: note.moved.map((m) => m.name),
        droppedMemberIds: note.moved.map((m) => m.id),
        // So a device can mask a name it has blocked.
        profileIds: note.moved.map((m) => m.profileId),
      },
    });
  } catch {
    /* history only */
  }
}
