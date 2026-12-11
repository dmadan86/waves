/**
 * The Ask Waves chat as it is kept on the phone: one JSON entry per account,
 * never synced. Pure: reading, capping and the next turn number. The caller
 * owns AsyncStorage and the random chat id.
 */

import { parseStatementDigest, type StatementDigest } from './statementDigest';
import type { AskChat, AskMessage } from './types';

/** The newest messages kept; older ones fall off the top. */
export const MAX_MESSAGES = 60;

export const historyKey = (viewerId: string): string => `waves.askChat:${viewerId}`;

const isMessage = (m: unknown): m is AskMessage => {
  const r = m as Partial<AskMessage> | null;
  if (!r || typeof r.id !== 'string' || typeof r.at !== 'number') return false;
  if (r.role === 'question') return typeof (r as { text?: unknown }).text === 'string';
  if (r.role === 'answer') {
    const a = r as Partial<Extract<AskMessage, { role: 'answer' }>>;
    // A command's button needs its sentence: without one the card cannot open the review.
    if (
      (a.card as { kind?: unknown } | undefined)?.kind === 'action' &&
      typeof (a.card as { heard?: unknown }).heard !== 'string'
    )
      return false;
    return (
      typeof a.turn === 'number' &&
      typeof a.source === 'string' &&
      typeof a.card === 'object' &&
      a.card !== null &&
      typeof (a.card as { kind?: unknown }).kind === 'string' &&
      Array.isArray(a.followUps)
    );
  }
  return false;
};

/** A stored chat, or null when there is none or it does not read; bad messages are dropped. */
export function parseChat(raw: string | null): AskChat | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<AskChat> | null;
    if (!parsed || typeof parsed.chatId !== 'string' || !Array.isArray(parsed.messages))
      return null;
    const attachment = parseStatementDigest(parsed.attachment);
    return {
      chatId: parsed.chatId,
      messages: capMessages(parsed.messages.filter(isMessage)),
      ...(attachment ? { attachment } : {}),
    };
  } catch {
    return null;
  }
}

export function capMessages(messages: readonly AskMessage[]): AskMessage[] {
  return messages.slice(Math.max(0, messages.length - MAX_MESSAGES));
}

/** The turn the next question opens: one past the last answer's. */
export function nextTurn(messages: readonly AskMessage[]): number {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]!;
    if (m.role === 'answer') return m.turn + 1;
  }
  return 1;
}

/**
 * The stored chat with anything asked before it finished loading: stored
 * messages first, then the pending ones, renumbered to follow on. The stored
 * chat's id is kept. Pending messages already in the stored chat (it may have
 * been written by the pending save itself) are not repeated.
 */
export function mergeLoaded(loaded: AskChat, pending: AskChat | null): AskChat {
  if (!pending || pending.messages.length === 0 || pending.chatId === loaded.chatId) return loaded;
  const seen = new Set(loaded.messages.map((m) => m.id));
  const fresh = pending.messages.filter((m) => !seen.has(m.id));
  if (fresh.length === 0) return loaded;
  const offset = nextTurn(loaded.messages) - 1;
  const renumbered = fresh.map((m) => (m.role === 'answer' ? { ...m, turn: m.turn + offset } : m));
  return {
    ...loaded,
    attachment: loaded.attachment ?? pending.attachment ?? null,
    messages: capMessages([...loaded.messages, ...renumbered]),
  };
}

/** The chat with a statement attached (replacing any), or with none. */
export function withAttachment(chat: AskChat, digest: StatementDigest | null): AskChat {
  return { ...chat, attachment: digest };
}

/**
 * The top-up card of `messageId` with `patch` applied: `retry` once its
 * re-run is claimed, `done` once it settled. Kept with the chat, so a second
 * tap or a reload can never run the question twice.
 */
export function updateTopup(
  chat: AskChat,
  messageId: string,
  patch: { done?: true; retry?: string },
): AskChat {
  return {
    ...chat,
    messages: chat.messages.map((m) =>
      m.id === messageId && m.role === 'answer' && m.card.kind === 'topup'
        ? { ...m, card: { ...m.card, ...patch } }
        : m,
    ),
  };
}

/** The top-up card of `messageId` marked done. */
export function markTopupDone(chat: AskChat, messageId: string): AskChat {
  return updateTopup(chat, messageId, { done: true });
}
