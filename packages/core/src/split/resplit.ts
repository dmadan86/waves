/**
 * Moving a departed member's part of a bill onto the people who remain. One
 * implementation for the phone and the web, so both write the same shares.
 */

import { computeShares, splitEqually } from './computeShares';
import { distributeProportionally } from './remainder';
import type { ComputeSharesInput, MemberId, ShareMap, SplitParams } from './types';
import { parseSplitParams, serialiseSplitParams } from './wire';

export type ResplitMode = 'keep' | 'share_equally' | 'proportional' | 'equal';
export const RESPLIT_MODES: readonly ResplitMode[] = [
  'keep',
  'share_equally',
  'proportional',
  'equal',
];

/**
 * A bill's stored shares as a map, or null when an amount is malformed. These are
 * the truth to re-split from. Recomputing from `split_params` can throw: a merge
 * of two members moves the shares and leaves the old member id in the params.
 */
export function storedShares(
  rows: readonly { readonly member_id: MemberId; readonly amount: string }[],
): ShareMap | null {
  try {
    return new Map(rows.map((row) => [row.member_id, BigInt(row.amount)]));
  } catch {
    return null;
  }
}

export interface ResplitInput extends Omit<ComputeSharesInput, 'participants'> {
  /** What each member holds on the bill now, departed ones included. */
  readonly shares: ShareMap;
  /** Who takes over: members with a share who are still in the group. */
  readonly remaining: readonly MemberId[];
}

/**
 * share_equally: what the remaining members do not already hold, equally among them.
 * proportional: the bill in the remaining members' existing ratio; percent and shares
 * bills stay percent and shares. equal: the whole bill equally. An equal bill stays equal.
 *
 * Leftover minor units follow the remainder rule (ADR-009), rotated by the expense
 * id. The shares always come from `computeShares` on the returned params, so they
 * sum to the bill and recompute to the same figures later; a member whose part
 * rounds to nothing is kept with a zero, as on any other bill.
 */
export function resplitShares(
  input: ResplitInput,
  mode: Exclude<ResplitMode, 'keep'>,
): { params: SplitParams; shares: ShareMap } {
  const params = resplitParams(input, mode);
  const { amount, currency, seed, remaining } = input;
  return {
    params,
    shares: computeShares({ amount, currency, seed, params, participants: remaining }),
  };
}

function resplitParams(
  { amount, params, seed, shares, remaining }: ResplitInput,
  mode: Exclude<ResplitMode, 'keep'>,
): SplitParams {
  if (params.kind === 'equal' || mode === 'equal') return { kind: 'equal' };

  if (mode === 'share_equally') {
    const held = remaining.reduce((sum, id) => sum + (shares.get(id) ?? 0n), 0n);
    const extra = splitEqually(amount - held, remaining, seed);
    return {
      kind: 'exact',
      amounts: Object.fromEntries(
        remaining.map((id) => [id, (shares.get(id) ?? 0n) + (extra.get(id) ?? 0n)]),
      ),
    };
  }

  // The typed ratio only if it names everyone who stays; otherwise what they hold.
  const typed =
    params.kind === 'percent' ? params.basisPoints : params.kind === 'shares' ? params.weights : {};
  if (remaining.every((id) => (typed[id] ?? 0) > 0)) {
    const weights = Object.fromEntries(remaining.map((id) => [id, typed[id] ?? 0]));
    if (params.kind === 'shares') return { kind: 'shares', weights };
    const points = distributeProportionally(
      10000n,
      new Map(remaining.map((id) => [id, BigInt(weights[id] ?? 0)])),
      seed,
    );
    return {
      kind: 'percent',
      basisPoints: Object.fromEntries([...points].map(([id, n]) => [id, Number(n)])),
    };
  }
  const amounts = distributeProportionally(
    amount,
    new Map(remaining.map((id) => [id, shares.get(id) ?? 0n])),
    seed,
  );
  return { kind: 'exact', amounts: Object.fromEntries(amounts) };
}

/** The parts of a stored bill a re-split reads, as both apps hold it. */
export interface ResplitCandidate {
  readonly expense: {
    readonly id: string;
    readonly currentVersion: {
      readonly version_no: number;
      readonly amount: string;
      readonly currency: string;
      readonly split_params: unknown;
      readonly shares: readonly { readonly member_id: MemberId; readonly amount: string }[];
    } | null;
  };
  readonly remainingParticipants: readonly MemberId[];
  readonly noneRemaining: boolean;
}

/** One bill as `waves_resplit_departed` takes it, or null for keep and for a bill nobody remains on. */
export function buildResplitItem(candidate: ResplitCandidate, mode: ResplitMode = 'share_equally') {
  const { expense, remainingParticipants: remaining, noneRemaining } = candidate;
  const v = expense.currentVersion;
  if (mode === 'keep' || noneRemaining || !v) return null;
  const { params, shares } = resplitShares(
    {
      amount: BigInt(v.amount),
      currency: v.currency,
      params: parseSplitParams(v.split_params),
      seed: expense.id,
      shares: storedShares(v.shares) ?? new Map(),
      remaining,
    },
    mode,
  );
  return {
    expense_id: expense.id,
    base_version_no: v.version_no,
    split_type: params.kind,
    split_params: serialiseSplitParams(params),
    shares: [...shares].map(([member_id, amount]) => ({ member_id, amount_minor: String(amount) })),
  };
}
