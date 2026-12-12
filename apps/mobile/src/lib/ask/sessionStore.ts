/**
 * Ask Waves day sessions, kept on this phone and nowhere else.
 *
 *   * **One entry per day per account per space**, `waves.askDay:<owner>:<YYYY-MM-DD>`
 *     for Personal and `waves.askDay:<owner>:<groupId>:<YYYY-MM-DD>` for a Family or
 *     Company space, so one space's chat is never read, listed or cleared by another's.
 *     in AsyncStorage. Never synced, never in the personal cloud backup, and
 *     Android Auto Backup is off for the whole app. Per day rather than one
 *     blob so a fortnight of answer cards never grows a single entry past what
 *     Android's AsyncStorage will read back.
 *   * **Sealed at rest** with the mirror's key (`sync/rowCipher`), bound to its
 *     own storage key, the way the Home snapshot is. Another account's entry
 *     cannot be opened under this one's key, and sign-out destroys the key.
 *   * **Scoped to the owner.** Every read and write names the account; a key
 *     for somebody else is never listed, read or pruned here.
 *   * **Pruned on open** to the last `MAX_DAYS` days, and the old single chat
 *     (`waves.askChat:<owner>`, plain JSON) is moved into days once and removed.
 *   * **Wiped at sign-out** (`sync/localWipe`), which account deletion goes
 *     through. A save still in flight when the wipe runs cannot write back.
 *
 * If the key cannot be read (a keystore error), the screen works from memory
 * and nothing is written: an unsealed copy is never the fallback.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

import { decryptWith, encryptWith, loadKey } from '@/sync/rowCipher';

import { historyKey, parseChat } from './history';
import {
  capDay,
  dayKeyPrefix,
  dayOfStorageKey,
  dayStorageKey,
  isKeptDay,
  migrateLegacyChat,
  type AskDayChat,
} from './sessions';
import type { AskChat } from './types';

// Per owner: reads, writes and the wipe run one at a time, and the wipe bumps
// the generation so anything started before it cannot write back afterwards.
const generation = new Map<string, number>();
const chain = new Map<string, Promise<unknown>>();
const gen = (owner: string): number => generation.get(owner) ?? 0;

function serialised<T>(owner: string, task: () => Promise<T>): Promise<T> {
  const run = (chain.get(owner) ?? Promise.resolve()).then(task, task);
  chain.set(
    owner,
    run.catch(() => {}),
  );
  return run;
}

async function ownerDayKeys(ownerId: string, space?: string): Promise<string[]> {
  const keys = await AsyncStorage.getAllKeys();
  return keys.filter((k) => dayOfStorageKey(ownerId, k, space) !== null);
}

function openDay(key: Uint8Array, raw: string | null, storageKey: string): AskChat | null {
  if (!raw) return null;
  try {
    return parseChat(decryptWith(key, raw, storageKey));
  } catch {
    // Not sealed, sealed under another key or for another entry: not this account's day.
    return null;
  }
}

/** Write one day, sealed. The caller is inside `serialised` and has checked the generation. */
async function writeDay(
  key: Uint8Array,
  ownerId: string,
  day: string,
  chat: AskChat,
  space?: string,
): Promise<void> {
  const storageKey = dayStorageKey(ownerId, day, space);
  const trimmed: AskChat = { ...chat, messages: capDay(chat.messages) };
  await AsyncStorage.setItem(storageKey, encryptWith(key, JSON.stringify(trimmed), storageKey));
}

/**
 * Today's session for this account, after moving the old single chat into
 * days (once) and dropping every day older than the kept window. Null when
 * there is none yet, or it could not be read.
 */
export function openAskToday(
  ownerId: string,
  today: string,
  newId: () => string,
  space?: string,
): Promise<AskChat | null> {
  const started = gen(ownerId);
  return serialised(ownerId, async () => {
    if (started !== gen(ownerId)) return null;
    let key: Uint8Array;
    try {
      key = await loadKey();
    } catch {
      return null;
    }
    if (started !== gen(ownerId)) return null;
    // The old single chat, moved into days once. A day already written is not
    // overwritten, so a move interrupted halfway can simply run again.
    // The old single chat was Personal's: only Personal moves it.
    const legacyKey = historyKey(ownerId);
    const legacy = space
      ? null
      : parseChat(await AsyncStorage.getItem(legacyKey).catch(() => null));
    if (legacy) {
      const existing = new Set(
        (await ownerDayKeys(ownerId)).map((k) => dayOfStorageKey(ownerId, k)),
      );
      for (const { day, chat } of migrateLegacyChat(legacy, today, newId)) {
        if (started !== gen(ownerId)) return null;
        if (!existing.has(day)) await writeDay(key, ownerId, day, chat);
      }
    }
    if (started !== gen(ownerId)) return null;
    if (!space) await AsyncStorage.removeItem(legacyKey).catch(() => undefined);
    // Prune: only this owner's days in this space, only those past the window.
    const stale = (await ownerDayKeys(ownerId, space)).filter(
      (k) => !isKeptDay(dayOfStorageKey(ownerId, k, space)!, today),
    );
    if (stale.length > 0) await AsyncStorage.removeMany(stale).catch(() => undefined);
    const storageKey = dayStorageKey(ownerId, today, space);
    return openDay(key, await AsyncStorage.getItem(storageKey), storageKey);
  });
}

/** Save one day's session. Dropped if the account was wiped since it started. */
export function saveAskDay(
  ownerId: string,
  day: string,
  chat: AskChat,
  space?: string,
): Promise<void> {
  const started = gen(ownerId);
  return serialised(ownerId, async () => {
    if (started !== gen(ownerId)) return;
    try {
      const key = await loadKey();
      if (started !== gen(ownerId)) return;
      await writeDay(key, ownerId, day, chat, space);
    } catch {
      // A missed save costs this turn its place in history, nothing else.
    }
  });
}

/** Every kept day of this account's, any order. Unreadable days are left out. */
export function listAskDays(ownerId: string, today: string, space?: string): Promise<AskDayChat[]> {
  const started = gen(ownerId);
  return serialised(ownerId, async () => {
    if (started !== gen(ownerId)) return [];
    try {
      const key = await loadKey();
      const keys = (await ownerDayKeys(ownerId, space)).filter((k) =>
        isKeptDay(dayOfStorageKey(ownerId, k, space)!, today),
      );
      if (keys.length === 0) return [];
      const raw = await AsyncStorage.getMany(keys);
      if (started !== gen(ownerId)) return [];
      return keys.flatMap((k) => {
        const chat = openDay(key, raw[k] ?? null, k);
        return chat ? [{ day: dayOfStorageKey(ownerId, k, space)!, chat }] : [];
      });
    } catch {
      return [];
    }
  });
}

/** One past day's session, to read. */
export function readAskDay(ownerId: string, day: string, space?: string): Promise<AskChat | null> {
  const started = gen(ownerId);
  return serialised(ownerId, async () => {
    if (started !== gen(ownerId)) return null;
    try {
      const key = await loadKey();
      const storageKey = dayStorageKey(ownerId, day, space);
      return openDay(key, await AsyncStorage.getItem(storageKey), storageKey);
    } catch {
      return null;
    }
  });
}

/** Delete one day (the person's choice, from the sheet). */
export function deleteAskDay(ownerId: string, day: string, space?: string): Promise<void> {
  return serialised(ownerId, () => AsyncStorage.removeItem(dayStorageKey(ownerId, day, space)));
}

/** Delete every day but `keep` (the person's "Clear all history"; today's chat stays). */
export function clearAskDays(ownerId: string, keep: string | null, space?: string): Promise<void> {
  return serialised(ownerId, async () => {
    const keys = (await ownerDayKeys(ownerId, space)).filter(
      (k) => dayOfStorageKey(ownerId, k, space) !== keep,
    );
    if (keys.length > 0) await AsyncStorage.removeMany(keys);
  });
}

/**
 * The sign-out wipe: every day of this account's and the old single chat.
 * Anything started before it cannot write back.
 */
export async function forgetAskSessions(ownerId: string): Promise<void> {
  generation.set(ownerId, gen(ownerId) + 1);
  await serialised(ownerId, async () => {
    const keys = await AsyncStorage.getAllKeys();
    const prefix = dayKeyPrefix(ownerId);
    await AsyncStorage.removeMany([
      ...keys.filter((k) => k.startsWith(prefix)),
      historyKey(ownerId),
    ]);
  });
}
