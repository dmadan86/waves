import {
  buildVoiceSplit,
  minorUnitScale,
  parseMinorInput,
  resolveIntentPeople,
  type CurrencyCode,
  type GroupUnits,
  type LearnedName,
  type SplitParams,
  type VoiceIntent,
  type VoiceNameCandidate,
  type VoiceSplitPlan,
} from '@waves/core';

import { activeMembers, displayName, isViewer, type MemberRow } from '@/data/types';
import type { useStrings } from '@/i18n';
import { voicePayerId } from '@/lib/voiceDraftPure';

type Strings = ReturnType<typeof useStrings>['t'];

export const EQUAL: SplitParams = { kind: 'equal' };

/**
 * A major-unit amount string to minor units in the given currency, or null when
 * it is not a number. The scale is the currency's own — 100 for rupees and
 * dollars, but 1 for yen and 1000 for dinar — so a "¥3000" expense is ¥3000, not
 * a hundredfold ¥300000. (Was a flat ×100, which only held for two-decimal
 * currencies.)
 */
export function toMinor(amount: string, currency: string): bigint | null {
  try {
    const minor = parseMinorInput(amount, currency as CurrencyCode);
    return minor > 0n ? minor : null;
  } catch {
    return null;
  }
}

/** The reader's corrections to who paid and who shares. */
export interface WhoEdit {
  payerId?: string;
  /** Several payers set in the sheet, each with their figure (against one total). */
  payers?: Record<string, bigint>;
  participantIds?: string[];
  /** A heard name settled with one tap ("Did you mean Renny?" → yes): its {@link nameKey} → member id. */
  picks?: Record<string, string>;
  /** A split set in the split sheet (exact, percent, shares or equal). */
  params?: SplitParams;
}

/** A group's members as the voice parser matches names against them. */
export function toCandidates(
  members: readonly MemberRow[] | undefined,
  viewerId: string | null | undefined,
): VoiceNameCandidate[] {
  return activeMembers(members).map((member) => ({
    id: member.id,
    // The viewer is "You" on screen but answers to their real name when spoken.
    name: member.profile?.display_name ?? displayName(member, viewerId),
    isMe: isViewer(member, viewerId),
  }));
}

/** The payer, people and split Save will write, and anything still in the way. */
export interface WhoView {
  intent: VoiceIntent;
  payerId: string | null;
  /** Everyone who paid, when the reader set more than one. */
  payers: Record<string, bigint> | null;
  participantIds: readonly string[];
  params: SplitParams;
  problems: VoiceSplitPlan['problems'];
  /** What the sentence meant and not the reader's correction on top of it. */
  edited: boolean;
}

export function planWho(
  intent: VoiceIntent,
  members: readonly VoiceNameCandidate[],
  edit: WhoEdit | null,
  amountMinor: bigint | null,
  draftCount: number,
  learned: readonly LearnedName[],
  families?: GroupUnits | null,
): WhoView {
  const resolved = resolveIntentPeople(intent, members, { learned, picks: edit?.picks });
  const plan = buildVoiceSplit(resolved, {
    memberIds: members.map((member) => member.id),
    meMemberId: members.find((member) => member.isMe)?.id ?? null,
    amountMinor,
    families,
    members,
  });
  let { payerId, participants: participantIds, params } = plan;
  payerId = voicePayerId(payerId, intent.payer.explicit === true, members);
  let problems = [...plan.problems];
  // One exact total cannot be spread over several expenses.
  if (params.kind === 'exact' && draftCount > 1) problems.push({ code: 'exact_sum_mismatch' });
  if (edit?.payerId) {
    payerId = edit.payerId;
    problems = problems.filter((problem) => problem.code !== 'payer_unresolved');
  }
  if (edit?.participantIds) {
    participantIds = edit.participantIds;
    params = EQUAL;
    problems = problems.filter(
      (problem) =>
        problem.code !== 'participant_unresolved' &&
        problem.code !== 'exact_sum_mismatch' &&
        problem.code !== 'percent_sum_mismatch' &&
        problem.code !== 'no_participants',
    );
    if (participantIds.length === 0) problems.push({ code: 'no_participants' });
  }
  if (edit?.params) {
    params = edit.params;
    problems = problems.filter(
      (problem) => problem.code !== 'exact_sum_mismatch' && problem.code !== 'percent_sum_mismatch',
    );
    // Set against one amount: still has to add up to the amount as it stands.
    if (params.kind === 'exact') {
      const sum = Object.values(params.amounts).reduce((total, value) => total + value, 0n);
      if (draftCount > 1 || (amountMinor !== null && sum !== amountMinor))
        problems.push({ code: 'exact_sum_mismatch' });
    }
  }
  return {
    intent: resolved,
    payerId,
    payers: edit?.payers ?? null,
    participantIds,
    params,
    problems,
    edited:
      edit?.payerId !== undefined ||
      edit?.participantIds !== undefined ||
      edit?.params !== undefined,
  };
}

/** A member's name as the review writes it: "You" for the speaker. */
export function whoName(members: readonly VoiceNameCandidate[], id: string, t: Strings): string {
  const member = members.find((candidate) => candidate.id === id);
  if (!member) return '';
  return member.isMe ? t.voice.youLabel : member.name;
}

/** The split in words when it is not the plain equal one: "Exact · Arjun 300,
 * Meera 200" or "All on Arjun". Null for an equal split. */
export function describeSplit(
  who: WhoView,
  members: readonly VoiceNameCandidate[],
  currency: string,
  t: Strings,
): string | null {
  const names = who.participantIds.map((id) => whoName(members, id, t));
  const { params } = who;
  if (params.kind === 'exact') {
    const scale = Number(minorUnitScale(currency));
    const parts = who.participantIds.map(
      (id, index) => `${names[index]} ${Number(params.amounts[id] ?? 0n) / scale}`,
    );
    return t.voice.splitExact.replace('{names}', parts.join(', '));
  }
  if (params.kind === 'percent') {
    const parts = who.participantIds.map(
      (id, index) => `${names[index]} ${(params.basisPoints[id] ?? 0) / 100}%`,
    );
    return t.voice.splitPercent.replace('{names}', parts.join(', '));
  }
  if (who.intent.splitMode === 'full_on' && !who.edited)
    return t.voice.splitFullOn.replace('{names}', names.join(', '));
  return null;
}
