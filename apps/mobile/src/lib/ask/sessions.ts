/**
 * Ask Waves, one session per day: the pure half.
 *
 * Each local calendar day is its own chat. Opening Ask shows today's; every
 * open on the same day continues it; the first open on a new day starts empty
 * and yesterday's joins the earlier sessions. The last {@link MAX_DAYS} days
 * are kept, on this phone only, and nothing older. A past day is read-only:
 * its answers were worked out from the data as it was that day.
 *
 * Here: storage keys, the day a message belongs to, the one-time move of the
 * old single chat into days, pruning, and what the Previous sessions sheet
 * shows. No storage, no React (that is `sessionStore` and `useAskChat`).
 */

import { addDaysToDay, isDayKey, localDayKey } from '@/lib/dates/day';

import { MAX_MESSAGES } from './history';
import type { AskChat, AskMessage } from './types';

/** Days kept, today included. */
export const MAX_DAYS = 14;
/**
 * Messages kept per day (a question and its answer are two, so 30 questions);
 * older ones fall off the top. The same cap the single chat had, and the one
 * `parseChat` applies on read.
 */
export const MAX_DAY_MESSAGES = MAX_MESSAGES;

/** Every day's entry for one account starts with this. */
export const dayKeyPrefix = (ownerId: string): string => `waves.askDay:${ownerId}:`;

/**
 * One chat per space. Personal keeps the original key (`...:<day>`), so no
 * stored chat moves; a Family or Company space is `...:<groupId>:<day>`, which
 * Personal's reader never takes for a day.
 */
export const scopePrefix = (ownerId: string, space?: string): string =>
  space ? `${dayKeyPrefix(ownerId)}${space}:` : dayKeyPrefix(ownerId);

export const dayStorageKey = (ownerId: string, day: string, space?: string): string =>
  `${scopePrefix(ownerId, space)}${day}`;

/** The day a storage key holds for this owner and space, or null when the key is not theirs. */
export function dayOfStorageKey(ownerId: string, key: string, space?: string): string | null {
  const prefix = scopePrefix(ownerId, space);
  if (!key.startsWith(prefix)) return null;
  const day = key.slice(prefix.length);
  return isDayKey(day) ? day : null;
}

/** The oldest day still kept when it is `today`. */
export const oldestKeptDay = (today: string): string => addDaysToDay(today, -(MAX_DAYS - 1));

/** Whether a stored day is still kept. A day after today (the clock was moved back) is kept. */
export const isKeptDay = (day: string, today: string): boolean => day >= oldestKeptDay(today);

/** The newest messages of one day. */
export function capDay(messages: readonly AskMessage[]): AskMessage[] {
  return messages.slice(Math.max(0, messages.length - MAX_DAY_MESSAGES));
}

/**
 * Messages grouped by the local day they were asked on. An answer stays with
 * its question, even one that came back after midnight.
 */
export function splitByDay(messages: readonly AskMessage[]): Map<string, AskMessage[]> {
  const days = new Map<string, AskMessage[]>();
  let current: string | null = null;
  for (const m of messages) {
    const day: string = m.role === 'question' || current === null ? localDayKey(m.at) : current;
    current = day;
    const list = days.get(day);
    if (list) list.push(m);
    else days.set(day, [m]);
  }
  return days;
}

export interface AskDayChat {
  day: string;
  chat: AskChat;
}

/**
 * The old single chat as day sessions: grouped by local day, only the days
 * still kept, newest last. The newest day keeps the old chat id and any
 * attached statement (they belonged to the chat as it was last used); the
 * others get fresh ids.
 */
export function migrateLegacyChat(
  legacy: AskChat,
  today: string,
  newId: () => string,
): AskDayChat[] {
  const days = [...splitByDay(legacy.messages).entries()]
    .filter(([day]) => isKeptDay(day, today))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return days.map(([day, messages], i) => {
    const newest = i === days.length - 1;
    return {
      day,
      chat: {
        chatId: newest ? legacy.chatId : newId(),
        messages: capDay(messages),
        ...(newest && legacy.attachment ? { attachment: legacy.attachment } : {}),
      },
    };
  });
}

export interface AskSessionSummary {
  day: string;
  /** The first question asked that day, as typed or as its chip read. */
  preview: string;
  questions: number;
}

/**
 * The Previous sessions sheet's rows: every kept day but today that has a
 * question in it, newest first.
 */
export function previousSessions(days: readonly AskDayChat[], today: string): AskSessionSummary[] {
  return days
    .filter(({ day }) => day !== today && isKeptDay(day, today))
    .map(({ day, chat }) => {
      const asked = chat.messages.filter((m) => m.role === 'question');
      const first = asked[0];
      return {
        day,
        preview: first && first.role === 'question' ? first.text : '',
        questions: asked.length,
      };
    })
    .filter((s) => s.questions > 0)
    .sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
}

/**
 * How a session's day is named: "Yesterday", else a weekday and date in the
 * phone's format (`format`, from `lib/dates/format`), with the year only when
 * it is not this year's.
 */
export function sessionDayLabel(
  day: string,
  today: string,
  yesterday: string,
  format: (day: string, options: Intl.DateTimeFormatOptions) => string,
): string {
  if (day === addDaysToDay(today, -1)) return yesterday;
  const sameYear = day.slice(0, 4) === today.slice(0, 4);
  return format(day, {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

/**
 * Whether a question may go out now. A past day is read-only: nothing typed or
 * tapped there is sent (a chip there is asked again in today's session).
 */
export function mayAsk(input: { readOnly: boolean; thinking: boolean; text: string }): boolean {
  return !input.readOnly && !input.thinking && input.text.trim() !== '';
}

/**
 * Whether the screen holding `loadedDay` should move on to today: only when
 * the day has really changed and nothing is being answered, so a day never
 * turns over in the middle of a question.
 */
export function shouldTurnDay(loadedDay: string | null, today: string, busy: boolean): boolean {
  return loadedDay !== null && loadedDay !== today && !busy;
}
