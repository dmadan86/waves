/** Re-splitting a departed member's share: the phone's `departedExpenses`, with the maths in @waves/core. */
import {
  RESPLIT_MODES,
  parseSplitParams,
  resplitShares,
  serialiseSplitParams,
  storedShares,
  type CurrencyCode,
  type ResplitMode,
} from '@waves/core';
import type { Expense, ResplitItem } from '@waves/api-client';

export interface Candidate {
  expense: Expense;
  memberShare: bigint;
  remainingParticipants: string[];
  perEach: bigint;
  noneRemaining: boolean;
  onlyViewerRemains: boolean;
}

/** Everyone who has left or been removed, so none of them is offered a share. */
export const departedIds = (members: readonly { id: string; left_at?: string | null }[] = []) =>
  new Set(members.filter((m) => m.left_at).map((m) => m.id));

/** Deleted expenses and zero shares never offer a change. Payers take precedence. */
export function classifyDepartedExpenses(
  expenses: readonly Expense[],
  memberId: string,
  viewerMemberId?: string,
  // Everyone else who has left or been removed: they can never receive a share.
  gone: ReadonlySet<string> = new Set(),
): { equal: Candidate[]; custom: Candidate[]; paid: Expense[] } {
  const equal: Candidate[] = [];
  const custom: Candidate[] = [];
  const paid: Expense[] = [];
  for (const expense of expenses) {
    const version = expense.currentVersion;
    if (expense.deleted_at || !version) continue;
    if (version.payers.some((p) => p.member_id === memberId && BigInt(p.amount) > 0n)) {
      paid.push(expense);
      continue;
    }
    const shares = storedShares(version.shares);
    if (!shares) continue;
    const memberShare = shares.get(memberId) ?? 0n;
    if (memberShare === 0n) continue;
    const remainingParticipants = [...shares]
      .filter(([id, amount]) => id !== memberId && !gone.has(id) && amount > 0n)
      .map(([id]) => id);
    const noneRemaining = remainingParticipants.length === 0;
    const candidate: Candidate = {
      expense,
      memberShare,
      remainingParticipants,
      noneRemaining,
      perEach: noneRemaining ? 0n : memberShare / BigInt(remainingParticipants.length),
      onlyViewerRemains:
        remainingParticipants.length === 1 && remainingParticipants[0] === viewerMemberId,
    };
    (version.split_type === 'equal' && !noneRemaining ? equal : custom).push(candidate);
  }
  return { equal, custom, paid };
}

export { RESPLIT_MODES, type ResplitMode };

/** The write for one bill, or null for keep and for a bill nobody remains on. Maths: core's `resplitShares`. */
export function buildResplitItem(
  candidate: Candidate,
  mode: ResplitMode = 'share_equally',
): ResplitItem | null {
  if (mode === 'keep' || candidate.noneRemaining) return null;
  const v = candidate.expense.currentVersion!;
  const { params, shares } = resplitShares(
    {
      amount: BigInt(v.amount),
      currency: v.currency as CurrencyCode,
      params: parseSplitParams(v.split_params),
      seed: candidate.expense.id,
      shares: storedShares(v.shares) ?? new Map(),
      remaining: candidate.remainingParticipants,
    },
    mode,
  );
  return {
    expense_id: candidate.expense.id,
    base_version_no: v.version_no,
    split_type: params.kind as ResplitItem['split_type'],
    split_params: serialiseSplitParams(params),
    shares: [...shares].map(([member_id, amount]) => ({ member_id, amount_minor: String(amount) })),
  };
}
