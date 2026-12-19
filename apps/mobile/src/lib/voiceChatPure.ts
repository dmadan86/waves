/**
 * The voice chat's rules, with no microphone and no React, so they can be
 * tested alone: when a spoken turn is over, where a clear expense is saved at
 * once, what a follow-up sentence is about, and the thread itself.
 *
 * The chat is the bar mic's one voice surface (owner's call, exp/voice-chat):
 * a clear expense is SAVED AT ONCE and shown as a card with Undo. That is a
 * deliberate exception to #1871 ("voice never saves without the review card"),
 * so it lives here and not in `voiceAutoAction` / `holdLanding`, which keep the
 * review-first rule for the old voice screen and its links. The check is the
 * pre-#1871 clean-expense rule: one destination that is already known, a clear
 * amount, and no payer, people or split to match first. The card it lands in
 * shows what was written, and Undo takes it back.
 */

import {
  amountIsUnambiguous,
  detectAddMember,
  detectBalanceQuery,
  detectCreateGroup,
  detectMoneyIntent,
  splitParticipantClause,
  type VoiceParseResult,
} from '@/lib/voiceExpense';
import type { HoldLanding } from '@/lib/holdVoicePure';
import type { SavedState } from '@/lib/followUpApply';
import type { SpendingLink } from '@/lib/assistantAnswers';

/* ───────────────────────────── saving at once ───────────────────────────── */

export interface ChatLaunch {
  /** The group the mic was opened in (or the default space), when it is one. */
  readonly launchGroupId: string | null;
  /** Opened from Personal: a sentence naming no group is the speaker's own. */
  readonly launchPersonal: boolean;
}

/**
 * Where a sentence read on the phone is saved with no review, or `later` (it
 * stays a draft). Several clear expenses in one breath ("lunch 200, taxi 300")
 * are all saved: each gets its own card, each its own Undo.
 */
export function chatLanding(
  result: VoiceParseResult,
  launch: ChatLaunch,
  openGroupIds: ReadonlySet<string>,
): HoldLanding {
  // One expense per "<amount> for <thing>" clause, as the review shows them.
  const items = result.parts ?? result.items;
  if (items.length === 0) return { kind: 'later' };
  const many = items.length > 1;
  // A number that could be read two ways is a question, never a write. With
  // several, each item's own amount must stand; there is no single reading.
  if (!many && !amountIsUnambiguous(result)) return { kind: 'later' };
  if (!items.every((item) => Number.isFinite(item.amountMajor) && item.amountMajor > 0))
    return { kind: 'later' };
  // A named payer, people or split must be matched to members first: the
  // full review does that, so it stays a draft.
  if (
    result.splitCount !== null ||
    splitParticipantClause(result.peopleText) !== null ||
    result.intent?.hasSocialDetail === true
  )
    return { kind: 'later' };

  const group = (id: string): HoldLanding =>
    openGroupIds.has(id) ? { kind: 'group', groupId: id } : { kind: 'later' };
  if (result.group?.kind === 'existing' && !result.personal) return group(result.group.groupId);
  // A group to create alongside the expense is a decision to see first.
  if (result.group) return { kind: 'later' };
  const source = result.intent?.groupSource;
  if (source === 'ambiguous' || source === 'unresolved') return { kind: 'later' };
  if (result.personal || launch.launchPersonal) return { kind: 'personal' };
  // Home with no default space: nowhere to put it without asking.
  if (launch.launchGroupId) return group(launch.launchGroupId);
  return { kind: 'later' };
}

/** The agent's reply is saved at once only when every card is a clean expense
 *  and it asked and answered nothing. */
export function chatAgentAddsAtOnce(plan: {
  cards: readonly { problem: boolean; action: { type: string } }[];
  answer: string | null;
  clarify: string | null;
}): boolean {
  return (
    plan.cards.length > 0 &&
    !plan.answer &&
    !plan.clarify &&
    plan.cards.every(
      (card) =>
        !card.problem &&
        (card.action.type === 'add_expense' || card.action.type === 'add_personal'),
    )
  );
}

/* ───────────────────────────── the end of a turn ───────────────────────────── */

/** This long with nothing new heard after some speech, and the turn is sent. */
export const PAUSE_MS = 1500;
/** This long with nothing heard at all, and the mic gives up (tap to talk again). */
export const SILENCE_GIVE_UP_MS = 8000;
/** Input loudness above this counts as speech, for engines with no interim words. */
export const SPEECH_LEVEL = 0.12;

export type PauseVerdict = 'listen' | 'send' | 'give-up';

/**
 * Whether the speaker has finished. `lastActivityAt` is the last time a new
 * word arrived or the input was loud; null while nothing has been heard.
 */
export function pauseVerdict(input: {
  startedAt: number;
  lastActivityAt: number | null;
  now: number;
}): PauseVerdict {
  if (input.lastActivityAt === null)
    return input.now - input.startedAt >= SILENCE_GIVE_UP_MS ? 'give-up' : 'listen';
  return input.now - input.lastActivityAt >= PAUSE_MS ? 'send' : 'listen';
}

/* ───────────────────────────── what a turn is about ───────────────────────────── */

const SPLIT_WITH =
  /^(?:(?:no|actually|ok|okay|and|also)[\s,]+)*(?:please\s+)?(?:split|share)(?:\s+(?:it|this|that))?\s+(?:with|between|among)\s+(.{1,120}?)[.!]?$/iu;

/** "split with Ravi and Priya" → "Ravi and Priya"; null for anything else. */
export function readSplitWith(text: string): string | null {
  const match = SPLIT_WITH.exec(text.trim());
  const names = match?.[1]?.trim();
  return names ? names : null;
}

/**
 * A command the chat does not run itself but the full voice screen does:
 * settle or remind someone, a balance question about a person or group, add
 * someone to a group, make a group. The chat offers that screen with the words.
 */
export function needsFullVoice(text: string): boolean {
  return (
    detectMoneyIntent(text) !== null ||
    detectBalanceQuery(text) !== null ||
    detectAddMember(text) !== null ||
    detectCreateGroup(text) !== null
  );
}

export type ChatRoute =
  /** The agent asked a question; this is the answer, with what prompted it. */
  | 'answer-agent'
  /** Take back the last saved expense. */
  | 'undo'
  /** Share the last saved expense with the people named. */
  | 'split'
  /** A correction or a follow-up answer about the last saved expense. */
  | 'correct'
  /** A new sentence: a question, an expense, a command. */
  | 'new';

/**
 * What one turn is about. `reading` is what the on-device correction reader
 * made of the sentence against the last saved expense (null when there is
 * none, or it read nothing).
 */
export function routeTurn(input: {
  text: string;
  hasSaved: boolean;
  agentAsking: boolean;
  undoLast: boolean;
  reading: 'undo' | 'undoAnswer' | 'fields' | 'answer' | null;
}): ChatRoute {
  if (input.agentAsking) return 'answer-agent';
  if (!input.hasSaved) return 'new';
  if (input.undoLast || input.reading === 'undo') return 'undo';
  if (readSplitWith(input.text) !== null) return 'split';
  if (input.reading) return 'correct';
  return 'new';
}

/* ───────────────────────────── the thread ───────────────────────────── */

export type ChatItem =
  /** What the speaker said (or typed), as heard. */
  | { readonly kind: 'you'; readonly id: string; readonly text: string }
  /** Waves is reading the turn. */
  | { readonly kind: 'thinking'; readonly id: string }
  /** An expense that was saved; `undone` once Undo took it back. */
  | {
      readonly kind: 'saved';
      readonly id: string;
      readonly saved: SavedState;
      /** Where it went: "Personal" or the group's name. */
      readonly where: string;
      /** The last change a follow-up made ("Changed to ₹500 ✓"). */
      readonly line: string | null;
      readonly undone: boolean;
    }
  /** Kept as a draft to look at (unclear, or not an expense the chat can save). */
  | { readonly kind: 'draft'; readonly id: string; readonly draftId: string }
  /** A plain reply: an answer, a notice, or an offer to open the full screen. */
  | {
      readonly kind: 'reply';
      readonly id: string;
      readonly text: string;
      readonly link?: SpendingLink | null;
      /** Open the full voice screen with these words. */
      readonly fullVoice?: string | null;
    }
  /** The agent asked something; the next turn answers it. */
  | {
      readonly kind: 'ask';
      readonly id: string;
      readonly text: string;
      readonly transcript: string;
    };

export type ChatAction =
  | {
      readonly type: 'say';
      readonly id: string;
      readonly text: string;
      readonly thinkingId: string;
    }
  | { readonly type: 'resolve'; readonly thinkingId: string; readonly items: readonly ChatItem[] }
  | {
      readonly type: 'update';
      readonly id: string;
      readonly saved: SavedState;
      readonly line: string | null;
    }
  | { readonly type: 'undone'; readonly id: string; readonly undone: boolean }
  | { readonly type: 'add'; readonly items: readonly ChatItem[] };

/** The thread after one action. Unknown ids change nothing. */
export function chatReducer(items: readonly ChatItem[], action: ChatAction): ChatItem[] {
  switch (action.type) {
    case 'say':
      return [
        ...items,
        { kind: 'you', id: action.id, text: action.text },
        { kind: 'thinking', id: action.thinkingId },
      ];
    case 'resolve': {
      const at = items.findIndex((item) => item.id === action.thinkingId);
      if (at < 0) return [...items, ...action.items];
      return [...items.slice(0, at), ...action.items, ...items.slice(at + 1)];
    }
    case 'update':
      return items.map((item) =>
        item.kind === 'saved' && item.id === action.id
          ? { ...item, saved: action.saved, line: action.line }
          : item,
      );
    case 'undone':
      return items.map((item) =>
        item.kind === 'saved' && item.id === action.id ? { ...item, undone: action.undone } : item,
      );
    case 'add':
      return [...items, ...action.items];
  }
}

/** The expense a follow-up applies to: the newest one saved and not undone. */
export function lastSaved(items: readonly ChatItem[]): Extract<ChatItem, { kind: 'saved' }> | null {
  for (let i = items.length - 1; i >= 0; i -= 1) {
    const item = items[i];
    if (item?.kind === 'saved' && !item.undone) return item;
  }
  return null;
}

/** The agent's open question: only while it is still the newest thing Waves said. */
export function openQuestion(
  items: readonly ChatItem[],
): Extract<ChatItem, { kind: 'ask' }> | null {
  for (let i = items.length - 1; i >= 0; i -= 1) {
    const item = items[i];
    if (!item || item.kind === 'you') continue;
    return item.kind === 'ask' ? item : null;
  }
  return null;
}

/** True while any turn is still being read. */
export function isThinking(items: readonly ChatItem[]): boolean {
  return items.some((item) => item.kind === 'thinking');
}
