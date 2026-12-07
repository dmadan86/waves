import type { MemberId, ShareMap, SplitParams } from './types';

export type RemovedOutcome =
  | { readonly status: 'unchanged' }
  | {
      readonly status: 'resplit';
      readonly params: SplitParams;
      readonly participants: MemberId[];
      readonly dropped: MemberId[];
    }
  | { readonly status: 'recheck'; readonly dropped: MemberId[] };

const without = <V>(map: Readonly<Record<string, V>>, removed: ReadonlySet<MemberId>) =>
  Object.fromEntries(Object.entries(map).filter(([id]) => !removed.has(id)));

/**
 * A share must never land on someone who has left. An equal or weighted split
 * simply forgets them and divides among who remains. A split with typed amounts
 * (exact, percent, adjustment) cannot be redone without guessing, so it comes
 * back as `recheck` for the person to fix, UNLESS `shares` (computed from the
 * split as sent) shows every leaver is on it for nothing: an old build ticks
 * everyone by default, and a leaver at zero costs nobody anything, so they are
 * just left off. Itemized and units always need a re-check.
 */
export function dropRemovedParticipants(
  params: SplitParams,
  participants: readonly MemberId[],
  removed: ReadonlySet<MemberId>,
  shares?: ShareMap,
): RemovedOutcome {
  const dropped = participants.filter((id) => removed.has(id));
  if (dropped.length === 0) return { status: 'unchanged' };
  const kept = participants.filter((id) => !removed.has(id));
  if (kept.length === 0) return { status: 'recheck', dropped };
  switch (params.kind) {
    case 'equal':
      return { status: 'resplit', params, participants: kept, dropped };
    case 'shares': {
      // Nothing left to weigh: only the leaver had any say.
      const weighted = kept.some(
        (id) => (params.weights[id] ?? 0) > 0 || (shares?.get(id) ?? 0n) !== 0n,
      );
      if (!weighted) return { status: 'recheck', dropped };
      return {
        status: 'resplit',
        params: { kind: 'shares', weights: without(params.weights, removed) },
        participants: kept,
        dropped,
      };
    }
    default:
  }
  if (!shares || dropped.some((id) => (shares.get(id) ?? 0n) !== 0n)) {
    return { status: 'recheck', dropped };
  }
  switch (params.kind) {
    case 'exact':
      return {
        status: 'resplit',
        params: { kind: 'exact', amounts: without(params.amounts, removed) },
        participants: kept,
        dropped,
      };
    case 'percent': {
      // The leaver's basis points (a sliver that rounds to nothing) go to the
      // biggest holder so the split still sums to 10000.
      const basisPoints = without(params.basisPoints, removed);
      const freed = dropped.reduce((sum, id) => sum + (params.basisPoints[id] ?? 0), 0);
      const top = Object.keys(basisPoints).sort(
        (a, b) => (basisPoints[b] ?? 0) - (basisPoints[a] ?? 0) || a.localeCompare(b),
      )[0];
      if (top) basisPoints[top] = (basisPoints[top] ?? 0) + freed;
      return {
        status: 'resplit',
        params: { kind: 'percent', basisPoints },
        participants: kept,
        dropped,
      };
    }
    case 'adjustment':
      return {
        status: 'resplit',
        params: { kind: 'adjustment', adjustments: without(params.adjustments, removed) },
        participants: kept,
        dropped,
      };
    default:
      return { status: 'recheck', dropped };
  }
}
