/** Re-splitting a departed member's share: ported from the phone's `departedExpenses` (same maths via @waves/core). */
import {
  computeShares,
  parseSplitParams,
  serialiseSplitParams,
  type CurrencyCode,
  type SplitParams,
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
    const shares = computed(expense);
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

function computed(expense: Expense): Map<string, bigint> {
  const v = expense.currentVersion!;
  return computeShares({
    amount: BigInt(v.amount),
    currency: v.currency as CurrencyCode,
    params: parseSplitParams(v.split_params),
    participants: v.shares.map((s) => s.member_id),
    seed: expense.id,
  });
}

export type ResplitMode = 'keep' | 'share_equally' | 'proportional' | 'equal';
export const RESPLIT_MODES: readonly ResplitMode[] = [
  'keep',
  'share_equally',
  'proportional',
  'equal',
];

/**
 * keep: no write. share_equally: only their part, equally among the rest.
 * proportional: their part follows the rest's existing ratio; percent and shares
 * bills stay percent and shares. equal: the whole bill equally among the rest.
 * All amounts come from computeShares, so they always add up to the bill.
 */
export function buildResplitItem(
  candidate: Candidate,
  memberId: string,
  mode: ResplitMode = 'share_equally',
): ResplitItem | null {
  if (mode === 'keep' || candidate.noneRemaining) return null;
  const { expense, remainingParticipants } = candidate;
  const v = expense.currentVersion!;
  const original = computed(expense);
  const base = {
    amount: BigInt(v.amount),
    currency: v.currency as CurrencyCode,
    participants: remainingParticipants,
    seed: expense.id,
  };
  const params = parseSplitParams(v.split_params);
  let next: SplitParams;
  let amounts = new Map<string, bigint>();
  if (v.split_type === 'equal' || mode === 'equal') {
    next = { kind: 'equal' };
    amounts = computeShares({ ...base, params: next });
  } else if (mode === 'share_equally') {
    const extra = computeShares({
      ...base,
      amount: original.get(memberId) ?? 0n,
      params: { kind: 'equal' },
    });
    amounts = new Map(
      remainingParticipants.map((id) => [id, (original.get(id) ?? 0n) + (extra.get(id) ?? 0n)]),
    );
    next = { kind: 'exact', amounts: Object.fromEntries(amounts) };
  } else {
    const weights = (from: Readonly<Record<string, number | bigint>>) =>
      Object.fromEntries(remainingParticipants.map((id) => [id, Number(from[id] ?? 0)]));
    if (params.kind === 'percent') {
      const bp = computeShares({
        ...base,
        amount: 10000n,
        params: { kind: 'shares', weights: weights(params.basisPoints) },
      });
      next = {
        kind: 'percent',
        basisPoints: Object.fromEntries([...bp].map(([id, n]) => [id, Number(n)])),
      };
    } else if (params.kind === 'shares') {
      next = { kind: 'shares', weights: weights(params.weights) };
    } else {
      // Exact amounts stay exact: proportional to what each kept, in bigint, so
      // shares above 2^53 are never rounded through a double.
      amounts = distributeByWeight(
        base.amount,
        remainingParticipants.map((id) => [id, original.get(id) ?? 0n] as const),
      );
      next = { kind: 'exact', amounts: Object.fromEntries(amounts) };
    }
    if (params.kind === 'percent' || params.kind === 'shares') {
      amounts = computeShares({ ...base, params: next });
    }
  }
  const kept = [...amounts].filter(([, amount]) => amount !== 0n);
  return {
    expense_id: expense.id,
    base_version_no: v.version_no,
    split_type: next.kind as ResplitItem['split_type'],
    split_params: serialiseSplitParams(next),
    shares: kept.map(([member_id, amount]) => ({ member_id, amount_minor: String(amount) })),
  };
}

/**
 * `total` split in proportion to bigint weights, largest remainder first (ties
 * by input order), so the parts always add up to `total` exactly. Equal split
 * when every weight is zero.
 */
export function distributeByWeight(
  total: bigint,
  weights: readonly (readonly [string, bigint])[],
): Map<string, bigint> {
  const sum = weights.reduce((acc, [, weight]) => acc + weight, 0n);
  const parts = weights.map(([id, weight]) =>
    sum === 0n
      ? ([id, total / BigInt(weights.length), total % BigInt(weights.length)] as const)
      : ([id, (total * weight) / sum, (total * weight) % sum] as const),
  );
  let left = total - parts.reduce((acc, [, floor]) => acc + floor, 0n);
  const order = parts
    .map((_, index) => index)
    .sort((a, b) => (parts[b]![2] > parts[a]![2] ? 1 : parts[b]![2] < parts[a]![2] ? -1 : a - b));
  const out = new Map(parts.map(([id, floor]) => [id, floor]));
  for (const index of order) {
    if (left <= 0n) break;
    const id = parts[index]![0];
    out.set(id, (out.get(id) ?? 0n) + 1n);
    left -= 1n;
  }
  return out;
}
