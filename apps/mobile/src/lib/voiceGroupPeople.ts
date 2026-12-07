/**
 * The people named in "create a group X with Joseph and Priya", lined up with the people the
 * reader already knows (core's `findKnownPeople` / `defaultMatchIndex`, through the agent's
 * `personCandidates` / `resolveGroupPeople`). A known person is added as themselves, an
 * ambiguous name waits for a pick, only an unknown name becomes a placeholder.
 */

import { defaultMatchIndex } from '@waves/core';

import type { AgentLocalData } from '@/lib/voiceAgentPlan';
import { personCandidates, type PersonCandidate, type PersonPick } from '@/lib/voiceAgentListPure';

export interface GroupPersonRow {
  spoken: string;
  candidates: PersonCandidate[];
  /** The chosen candidate's index, or null for a new person. */
  pick: PersonPick;
  /** Someone fits but not by full name (or several do) and none was picked: ask, never guess. */
  ambiguous: boolean;
}

export function groupPeopleRows(
  names: readonly string[],
  picks: Readonly<Record<number, PersonPick>>,
  local: AgentLocalData,
): GroupPersonRow[] {
  return names.map((spoken, index) => {
    const candidates = personCandidates(spoken, local);
    const picked = index in picks;
    const pick = picked ? (picks[index] ?? null) : defaultMatchIndex(spoken, candidates);
    return {
      spoken,
      candidates,
      pick,
      ambiguous: !picked && pick === null && candidates.length > 0,
    };
  });
}

/** Every name has an answer: no one is left waiting for a pick. */
export function groupPeopleSettled(rows: readonly GroupPersonRow[]): boolean {
  return rows.every((row) => !row.ambiguous);
}
