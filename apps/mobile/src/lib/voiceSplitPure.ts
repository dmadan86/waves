/**
 * The voice screen's split sheet speaks the add-expense editor's language
 * (a split kind, the people in it and one text entry per person); the two
 * places it writes back to speak others — the agent's proposal
 * (`{ mode, shares: [{ memberId, value }] }`) and the core `SplitParams` the
 * basic review saves with. These are the conversions, kept pure and tested.
 */

import {
  byCodeUnit,
  dropRemovedParticipants,
  formatMinorInput,
  type CurrencyCode,
  type SplitParams,
  type VoiceAgentAction,
} from '@waves/core';

import { scaleAmounts } from '@/lib/assistantRescale';
import { previewShares } from '@/lib/expenseEdit';
import { formatEntry, SplitKind, type SplitEntries } from '@/lib/split';

export type AgentSplit = Extract<VoiceAgentAction, { type: 'add_expense' }>['split'];

/** What the sheet edits: who paid, the kind of split, who is in it, and the figures. */
export interface SplitEdit {
  readonly payerId: string;
  readonly kind: SplitKind;
  readonly participants: readonly string[];
  readonly entries: SplitEntries;
}

/** The sheet's seed from an agent proposal. */
export function splitEditFromAgent(
  paidByMemberId: string,
  split: AgentSplit,
  currency: string,
): SplitEdit {
  const participants = [...new Set(split.shares.map((share) => share.memberId))];
  const entries: Record<string, string> = {};
  const kind =
    split.mode === 'exact'
      ? SplitKind.Exact
      : split.mode === 'percent'
        ? SplitKind.Percent
        : split.mode === 'shares'
          ? SplitKind.Shares
          : SplitKind.Equal;
  for (const share of split.shares) {
    if (share.value === undefined) continue;
    entries[share.memberId] =
      kind === SplitKind.Exact && /^\d+$/.test(share.value)
        ? formatMinorInput(BigInt(share.value), currency as CurrencyCode)
        : share.value;
  }
  return { payerId: paidByMemberId, kind, participants, entries };
}

/** The sheet's seed from the basic review's plan. */
export function splitEditFromParams(
  payerId: string,
  params: SplitParams,
  participants: readonly string[],
  currency: string,
): SplitEdit {
  const entries: Record<string, string> = {};
  let kind = SplitKind.Equal;
  if (params.kind === 'exact') {
    kind = SplitKind.Exact;
    for (const id of participants)
      entries[id] = formatMinorInput(params.amounts[id] ?? 0n, currency as CurrencyCode);
  } else if (params.kind === 'percent') {
    kind = SplitKind.Percent;
    for (const id of participants)
      entries[id] = formatEntry('percent', params.basisPoints[id] ?? 0);
  } else if (params.kind === 'shares') {
    kind = SplitKind.Shares;
    for (const id of participants) entries[id] = String(params.weights[id] ?? 0);
  }
  return { payerId, kind, participants: [...participants], entries };
}

/** Core split params back into the agent's proposal shape. */
export function agentSplitFrom(params: SplitParams, participants: readonly string[]): AgentSplit {
  if (params.kind === 'exact')
    return {
      mode: 'exact',
      shares: participants.map((memberId) => ({
        memberId,
        value: String(params.amounts[memberId] ?? 0n),
      })),
    };
  if (params.kind === 'percent')
    return {
      mode: 'percent',
      shares: participants.map((memberId) => ({
        memberId,
        value: formatEntry('percent', params.basisPoints[memberId] ?? 0),
      })),
    };
  if (params.kind === 'shares')
    return {
      mode: 'shares',
      shares: participants.map((memberId) => ({
        memberId,
        value: String(params.weights[memberId] ?? 0),
      })),
    };
  return { mode: 'equal', shares: participants.map((memberId) => ({ memberId })) };
}

/** A split set in the sheet for ONE heard expense; `amount` is what it was set against. */
export interface DraftSplit {
  amount: bigint;
  payerId: string;
  payers: Record<string, bigint>;
  params: SplitParams;
  participants: string[];
  /** The group it was set for: a split never follows an expense to another group. */
  groupId: string;
}

/**
 * The split saved for one draft, or null when there is none or the draft's amount has changed
 * since (a split set against 500 must not be written onto 600): then the review's own plan applies.
 */
export function draftSplitFor(
  splits: Readonly<Record<string, DraftSplit>>,
  key: string,
  amount: bigint | null,
  groupId: string | undefined,
): DraftSplit | null {
  const found = splits[key];
  if (!found || amount === null || found.groupId !== groupId) return null;
  if (found.amount === amount) return found;
  // The amount changed: typed amounts no longer fit it, but who shares, who paid and the
  // percentages or shares still do (the payers are scaled to the new total).
  if (found.params.kind === 'exact') return null;
  return { ...found, amount, payers: scaleAmounts(found.payers, found.amount, amount) };
}

/**
 * The expense the sheet moves to after this one: the next in order (wrapping round) whose split
 * has not been set yet. Null when every other expense has one.
 */
export function nextUneditedKey(
  keys: readonly string[],
  edited: ReadonlySet<string>,
  current: string,
): string | null {
  const at = keys.indexOf(current);
  for (let step = 1; step < keys.length; step += 1) {
    const key = keys[(at + step) % keys.length];
    if (key !== undefined && !edited.has(key)) return key;
  }
  return null;
}

/**
 * The batch's plan flags "sum mismatch" when ONE spoken exact (or percent) split cannot cover
 * several expenses. Once every ticked expense has its own split from the sheet, that flag no
 * longer applies and must not hold Save.
 */
export function withoutBatchMismatch<P extends { code: string }>(
  problems: readonly P[],
  drafts: readonly { key: string; amount: bigint | null }[],
  splits: Readonly<Record<string, DraftSplit>>,
  groupId: string | undefined,
): P[] {
  const fixed =
    drafts.length > 0 &&
    drafts.every((draft) => draftSplitFor(splits, draft.key, draft.amount, groupId) !== null);
  return fixed
    ? problems.filter(
        (problem) =>
          problem.code !== 'exact_sum_mismatch' && problem.code !== 'percent_sum_mismatch',
      )
    : [...problems];
}

/** What Done does on the "Paid by" view: apply and close when the whole split is valid, else go back. */
export function payerDoneAction(ready: boolean): 'apply' | 'back' {
  return ready ? 'apply' : 'back';
}

/** The review's plan for a lone expense: the split it carried from the sheet, so Save and the card agree. */
export function planFromOwn(own: DraftSplit): {
  payerId: string;
  payers: Record<string, bigint>;
  participantIds: string[];
  params: SplitParams;
} {
  return {
    payerId: own.payerId,
    payers: own.payers,
    participantIds: own.participants,
    params: own.params,
  };
}

/** How the ticked expenses' own splits compare, for the batch's Paid by and Split with rows. */
export function batchPlanShape(own: readonly (DraftSplit | null)[]): {
  none: boolean;
  sameSplit: boolean;
  samePayer: boolean;
} {
  const set = own.filter((item): item is DraftSplit => item !== null);
  const every = set.length > 0 && set.length === own.length;
  const first = set[0];
  const splitSig = (item: DraftSplit): string =>
    `${item.params.kind}|${[...item.participants].sort(byCodeUnit).join(',')}`;
  const paySig = (item: DraftSplit): string => Object.keys(item.payers).sort(byCodeUnit).join(',');
  return {
    none: set.length === 0,
    sameSplit: every && !!first && set.every((item) => splitSig(item) === splitSig(first)),
    samePayer: every && !!first && set.every((item) => paySig(item) === paySig(first)),
  };
}

/**
 * One expense's own split once people who have left are taken off it: unchanged, split again
 * without them, or needing a re-check (typed amounts for someone who is gone).
 */
export function overrideAfterLeavers(
  own: DraftSplit,
  currency: string,
  seed: string,
  gone: ReadonlySet<string>,
):
  | { status: 'ok' }
  | { status: 'resplit'; params: SplitParams; participants: readonly string[] }
  | { status: 'recheck'; dropped: readonly string[] } {
  const shares = previewShares({
    amount: own.amount,
    currency,
    params: own.params,
    participants: [...own.participants],
    seed,
  });
  const outcome = dropRemovedParticipants(own.params, own.participants, gone, shares ?? undefined);
  if (outcome.status === 'recheck') return { status: 'recheck', dropped: outcome.dropped };
  if (outcome.status === 'resplit')
    return { status: 'resplit', params: outcome.params, participants: outcome.participants };
  return { status: 'ok' };
}

/** The group the people named with a new group (and an expense in the same sentence) are added to. */
export function ghostGroupId(dest: { kind: string; groupId?: string }): string {
  return dest.kind === 'people' || dest.kind === 'add-member' || dest.kind === 'create'
    ? (dest.groupId ?? '')
    : '';
}
