import type { MemberId, SplitParams } from './types';

export type RemovedOutcome =
  | { readonly status: 'unchanged' }
  | {
      readonly status: 'resplit';
      readonly params: SplitParams;
      readonly participants: MemberId[];
      readonly dropped: MemberId[];
    }
  | { readonly status: 'recheck'; readonly dropped: MemberId[] };

/**
 * A share must never land on someone who has left. An equal or weighted split
 * simply forgets them and divides among who remains; any split with amounts
 * the person typed (exact, percent, adjustment, itemized, units) cannot be
 * redone without guessing, so it comes back as `recheck` for the person to fix.
 */
export function dropRemovedParticipants(
  params: SplitParams,
  participants: readonly MemberId[],
  removed: ReadonlySet<MemberId>,
): RemovedOutcome {
  const dropped = participants.filter((id) => removed.has(id));
  if (dropped.length === 0) return { status: 'unchanged' };
  const kept = participants.filter((id) => !removed.has(id));
  if (kept.length === 0) return { status: 'recheck', dropped };
  if (params.kind === 'equal') {
    return { status: 'resplit', params, participants: kept, dropped };
  }
  if (params.kind === 'shares') {
    const weights = Object.fromEntries(
      Object.entries(params.weights).filter(([id]) => !removed.has(id)),
    );
    return { status: 'resplit', params: { kind: 'shares', weights }, participants: kept, dropped };
  }
  return { status: 'recheck', dropped };
}
