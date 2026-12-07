/**
 * The voice screen's split sheet speaks the add-expense editor's language
 * (a split kind, the people in it and one text entry per person); the two
 * places it writes back to speak others — the agent's proposal
 * (`{ mode, shares: [{ memberId, value }] }`) and the core `SplitParams` the
 * basic review saves with. These are the conversions, kept pure and tested.
 */

import {
  formatMinorInput,
  type CurrencyCode,
  type SplitParams,
  type VoiceAgentAction,
} from '@waves/core';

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
  return found && amount !== null && found.amount === amount && found.groupId === groupId
    ? found
    : null;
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
