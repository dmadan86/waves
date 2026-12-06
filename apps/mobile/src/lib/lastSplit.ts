import type { MemberId } from '@waves/core';

import type { ExpenseRow } from '../data/types';
import { editStateFromVersion } from './expenseEdit';
import { SplitKind, type SplitEntries } from './split';

export interface LastSplitSeed {
  splitKind: SplitKind;
  participants: MemberId[];
  weights: SplitEntries;
  percents: SplitEntries;
  payer: MemberId | null;
}

/** The split and sole payer to carry forward from the group's newest bill. */
export function lastSplitSeed(
  rows: readonly ExpenseRow[],
  liveMemberIds: readonly MemberId[],
  myMemberId: MemberId | null,
): LastSplitSeed | null {
  const newest = [...rows]
    .filter((row) => !row.deleted_at && row.currentVersion)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const version = newest?.currentVersion;
  if (!version || version.split_type === 'units' || version.split_params.kind === 'units')
    return null;

  const live = new Set(liveMemberIds);
  const state = editStateFromVersion(version, myMemberId);
  const participants = state.participants.filter((id) => live.has(id));
  if (participants.length === 0) return null;

  return {
    splitKind: state.splitKind === SplitKind.Exact ? SplitKind.Equal : state.splitKind,
    participants,
    weights: state.splitKind === SplitKind.Exact ? {} : state.weights,
    percents: state.splitKind === SplitKind.Exact ? {} : state.percents,
    payer:
      version.payers.length === 1 && live.has(version.payers[0].member_id)
        ? version.payers[0].member_id
        : myMemberId,
  };
}
