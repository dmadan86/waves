/**
 * Ask Waves, one session per local day: the day a message belongs to (in the
 * phone's own time zone, across midnight), the 14-day window, the per-account
 * scope, the sign-out wipe, the one-time move of the old single chat into
 * days, and the read-only view of a past day never sending anything.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { addDaysToDay, isDayKey, localDayKey } from '../src/lib/dates/day';
import { historyKey } from '../src/lib/ask/history';
import {
  dayKeyPrefix,
  dayOfStorageKey,
  dayStorageKey,
  isKeptDay,
  MAX_DAYS,
  mayAsk,
  migrateLegacyChat,
  oldestKeptDay,
  previousSessions,
  sessionDayLabel,
  shouldTurnDay,
  splitByDay,
} from '../src/lib/ask/sessions';
import type { AskAnswerMessage, AskChat, AskMessage } from '../src/lib/ask/types';

// A stand-in for the mirror cipher that keeps its one property that matters
// here: a value sealed for one storage key does not open under another.
vi.mock('@/sync/rowCipher', () => ({
  loadKey: async () => new Uint8Array(1),
  encryptWith: (_k: unknown, v: string, aad?: string) => `v1:${aad ?? ''}|${v}`,
  decryptWith: (_k: unknown, v: string, aad?: string) => {
    const head = `v1:${aad ?? ''}|`;
    if (!v.startsWith(head)) throw new Error('does not open');
    return v.slice(head.length);
  },
}));

const store = await import('../src/lib/ask/sessionStore');

const ORIGINAL_TZ = process.env.TZ;
const withTz = (tz: string): void => {
  process.env.TZ = tz;
};

let n = 0;
const id = (): string => `id-${++n}`;
const q = (text: string, at: number): AskMessage => ({ id: id(), role: 'question', text, at });
const a = (turn: number, at: number): AskAnswerMessage => ({
  id: id(),
  role: 'answer',
  at,
  turn,
  source: 'phone',
  intent: 'total',
  request: null,
  card: { kind: 'text', text: 'ok' },
  followUps: [],
});
/** A local wall-clock time in the zone set by `withTz`. */
const local = (y: number, mo: number, d: number, h = 12, mi = 0): number =>
  new Date(y, mo - 1, d, h, mi).getTime();

beforeEach(async () => {
  await (AsyncStorage as unknown as { clear: () => Promise<void> }).clear();
  withTz('Asia/Kolkata');
});
afterEach(() => {
  process.env.TZ = ORIGINAL_TZ;
});

describe('the day key is the phone’s local calendar day', () => {
  it('follows the time zone, not UTC', () => {
    // 19:00 UTC on 10 Dec is 00:30 on 11 Dec in India and 14:00 on 10 Dec in New York.
    const at = Date.UTC(2026, 11, 10, 19, 0);
    withTz('Asia/Kolkata');
    expect(localDayKey(at)).toBe('2026-12-11');
    withTz('America/New_York');
    expect(localDayKey(at)).toBe('2026-12-10');
    withTz('UTC');
    expect(localDayKey(at)).toBe('2026-12-10');
  });

  it('turns over at local midnight', () => {
    expect(localDayKey(local(2026, 12, 10, 23, 59))).toBe('2026-12-10');
    expect(localDayKey(local(2026, 12, 11, 0, 0))).toBe('2026-12-11');
  });

  it('moves whole days, across months, years and DST changes', () => {
    expect(addDaysToDay('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysToDay('2026-03-01', -1)).toBe('2026-02-28');
    withTz('America/New_York');
    expect(addDaysToDay('2026-03-08', 1)).toBe('2026-03-09');
    expect(isDayKey('2026-02-30')).toBe(false);
    expect(isDayKey('2026-02-28')).toBe(true);
  });

  it('puts each question on its own day and keeps an answer with its question past midnight', () => {
    const late = q('spent today?', local(2026, 12, 10, 23, 59));
    const answer = a(1, local(2026, 12, 11, 0, 1));
    const next = q('and now?', local(2026, 12, 11, 0, 2));
    const days = splitByDay([late, answer, next]);
    expect([...days.keys()]).toEqual(['2026-12-10', '2026-12-11']);
    expect(days.get('2026-12-10')!.map((m) => m.id)).toEqual([late.id, answer.id]);
    expect(days.get('2026-12-11')!.map((m) => m.id)).toEqual([next.id]);
  });

  it('turns the day on the next open or focus, never mid-answer', () => {
    expect(shouldTurnDay('2026-12-10', '2026-12-11', false)).toBe(true);
    expect(shouldTurnDay('2026-12-10', '2026-12-11', true)).toBe(false);
    expect(shouldTurnDay('2026-12-11', '2026-12-11', false)).toBe(false);
    expect(shouldTurnDay(null, '2026-12-11', false)).toBe(false);
  });
});

describe('the 14-day window', () => {
  it('keeps today and the 13 days before it', () => {
    const today = '2026-12-11';
    expect(MAX_DAYS).toBe(14);
    expect(oldestKeptDay(today)).toBe('2026-11-28');
    expect(isKeptDay('2026-11-28', today)).toBe(true);
    expect(isKeptDay('2026-11-27', today)).toBe(false);
    expect(isKeptDay(today, today)).toBe(true);
  });

  it('prunes older days on open, and only this account’s', async () => {
    const today = '2026-12-11';
    const chat: AskChat = { chatId: 'c', messages: [q('hi', local(2026, 11, 1))] };
    await store.saveAskDay('me', '2026-11-27', chat);
    await store.saveAskDay('me', '2026-11-28', chat);
    await store.saveAskDay('them', '2026-11-01', chat);
    await store.openAskToday('me', today, id);
    const keys = await AsyncStorage.getAllKeys();
    expect(keys).not.toContain(dayStorageKey('me', '2026-11-27'));
    expect(keys).toContain(dayStorageKey('me', '2026-11-28'));
    // Somebody else's day is not this open's to prune.
    expect(keys).toContain(dayStorageKey('them', '2026-11-01'));
  });

  it('lists earlier days newest first, without today or empty days', () => {
    const today = '2026-12-11';
    const day = (d: string, ...texts: string[]) => ({
      day: d,
      chat: { chatId: d, messages: texts.map((t) => q(t, 0)) },
    });
    const rows = previousSessions(
      [
        day('2026-12-09', 'first on the 9th', 'second'),
        day(today, 'today'),
        day('2026-12-10', 'yesterday q'),
        day('2026-12-08'),
        day('2026-11-01', 'too old'),
      ],
      today,
    );
    expect(rows).toEqual([
      { day: '2026-12-10', preview: 'yesterday q', questions: 1 },
      { day: '2026-12-09', preview: 'first on the 9th', questions: 2 },
    ]);
  });

  it('names yesterday as Yesterday and other days by weekday and date', () => {
    const format = (d: string, o: Intl.DateTimeFormatOptions) =>
      `${d}|${o.weekday}|${o.year ?? ''}`;
    expect(sessionDayLabel('2026-12-10', '2026-12-11', 'Yesterday', format)).toBe('Yesterday');
    expect(sessionDayLabel('2026-12-08', '2026-12-11', 'Yesterday', format)).toBe(
      '2026-12-08|long|',
    );
    expect(sessionDayLabel('2026-12-30', '2027-01-02', 'Yesterday', format)).toBe(
      '2026-12-30|long|numeric',
    );
  });
});

describe('scoped to the signed-in account', () => {
  it('keys carry the owner, and another owner’s keys are not read as theirs', () => {
    expect(dayStorageKey('a', '2026-12-11')).toBe('waves.askDay:a:2026-12-11');
    expect(dayOfStorageKey('a', 'waves.askDay:a:2026-12-11')).toBe('2026-12-11');
    expect(dayOfStorageKey('a', 'waves.askDay:ab:2026-12-11')).toBeNull();
    expect(dayOfStorageKey('ab', 'waves.askDay:a:2026-12-11')).toBeNull();
  });

  it('one account never sees another’s sessions', async () => {
    const today = '2026-12-11';
    await store.saveAskDay('a', '2026-12-10', { chatId: 'x', messages: [q('a asks', 1)] });
    expect(await store.listAskDays('b', today)).toEqual([]);
    expect(await store.readAskDay('b', '2026-12-10')).toBeNull();
    expect((await store.listAskDays('a', today)).map((d) => d.day)).toEqual(['2026-12-10']);
  });

  it('a day copied under another account’s key does not open', async () => {
    await store.saveAskDay('a', '2026-12-10', { chatId: 'x', messages: [q('a asks', 1)] });
    const sealed = await AsyncStorage.getItem(dayStorageKey('a', '2026-12-10'));
    await AsyncStorage.setItem(dayStorageKey('b', '2026-12-10'), sealed!);
    expect(await store.readAskDay('b', '2026-12-10')).toBeNull();
  });

  it('is never written in the clear', async () => {
    await store.saveAskDay('a', '2026-12-10', { chatId: 'x', messages: [q('secret', 1)] });
    const raw = await AsyncStorage.getItem(dayStorageKey('a', '2026-12-10'));
    expect(raw!.startsWith('v1:')).toBe(true);
  });
});

describe('the sign-out wipe', () => {
  it('removes every day of the account and the old chat, and nobody else’s', async () => {
    await store.saveAskDay('me', '2026-12-10', { chatId: 'x', messages: [q('q', 1)] });
    await store.saveAskDay('me', '2026-12-11', { chatId: 'y', messages: [q('q', 1)] });
    await store.saveAskDay('other', '2026-12-11', { chatId: 'z', messages: [q('q', 1)] });
    await AsyncStorage.setItem(historyKey('me'), '{}');
    await store.forgetAskSessions('me');
    const keys = await AsyncStorage.getAllKeys();
    expect(keys.filter((k) => k.startsWith(dayKeyPrefix('me')))).toEqual([]);
    expect(keys).not.toContain(historyKey('me'));
    expect(keys).toContain(dayStorageKey('other', '2026-12-11'));
  });

  it('a save in flight when the wipe runs cannot write back', async () => {
    const saving = store.saveAskDay('me', '2026-12-11', { chatId: 'x', messages: [q('q', 1)] });
    const wiping = store.forgetAskSessions('me');
    await Promise.all([saving, wiping]);
    expect(await AsyncStorage.getItem(dayStorageKey('me', '2026-12-11'))).toBeNull();
  });

  it('is what sync/localWipe runs for the departing owner', () => {
    const wipe = readFileSync(join(__dirname, '../src/sync/localWipe.ts'), 'utf8');
    expect(wipe).toMatch(/forgetAskSessions\(ownerId\)/);
  });
});

describe('moving the old single chat into days, once', () => {
  it('groups by local day, keeps the last 14, newest keeps the chat id and statement', () => {
    const today = '2026-12-11';
    const old = q('too old', local(2026, 11, 20));
    const d9 = q('on the 9th', local(2026, 12, 9, 9));
    const d9a = a(1, local(2026, 12, 9, 9, 1));
    const d10 = q('on the 10th', local(2026, 12, 10, 21));
    const attachment = {
      name: 'stmt.pdf',
      count: 3,
    } as unknown as AskChat['attachment'];
    const days = migrateLegacyChat(
      { chatId: 'legacy', messages: [old, d9, d9a, d10], attachment },
      today,
      () => 'fresh',
    );
    expect(days.map((d) => d.day)).toEqual(['2026-12-09', '2026-12-10']);
    expect(days[0]!.chat.messages.map((m) => m.id)).toEqual([d9.id, d9a.id]);
    expect(days[0]!.chat.chatId).toBe('fresh');
    expect(days[0]!.chat.attachment).toBeUndefined();
    expect(days[1]!.chat.chatId).toBe('legacy');
    expect(days[1]!.chat.attachment).toBe(attachment);
  });

  it('runs on open, removes the old entry, and today comes back as its own day', async () => {
    const today = '2026-12-11';
    const legacy: AskChat = {
      chatId: 'legacy',
      messages: [
        q('yesterday', local(2026, 12, 10, 10)),
        a(1, local(2026, 12, 10, 10, 1)),
        q('this morning', local(2026, 12, 11, 8)),
        a(2, local(2026, 12, 11, 8, 1)),
      ],
    };
    await AsyncStorage.setItem(historyKey('me'), JSON.stringify(legacy));
    const opened = await store.openAskToday('me', today, id);
    expect(opened?.messages.map((m) => (m.role === 'question' ? m.text : m.turn))).toEqual([
      'this morning',
      2,
    ]);
    expect(await AsyncStorage.getItem(historyKey('me'))).toBeNull();
    const yesterday = await store.readAskDay('me', '2026-12-10');
    expect(yesterday?.messages).toHaveLength(2);
    // A second open finds nothing left to move and changes nothing.
    const again = await store.openAskToday('me', today, id);
    expect(again?.messages).toHaveLength(2);
  });

  it('never overwrites a day that is already there', async () => {
    const today = '2026-12-11';
    await store.saveAskDay('me', today, { chatId: 'now', messages: [q('kept', 1)] });
    await AsyncStorage.setItem(
      historyKey('me'),
      JSON.stringify({ chatId: 'legacy', messages: [q('old copy', local(2026, 12, 11, 7))] }),
    );
    const opened = await store.openAskToday('me', today, id);
    expect(opened?.chatId).toBe('now');
  });
});

describe('a past day is read-only', () => {
  it('nothing may be sent from it', () => {
    expect(mayAsk({ readOnly: true, thinking: false, text: 'how much this month' })).toBe(false);
    expect(mayAsk({ readOnly: false, thinking: false, text: 'how much this month' })).toBe(true);
    expect(mayAsk({ readOnly: false, thinking: true, text: 'x' })).toBe(false);
    expect(mayAsk({ readOnly: false, thinking: false, text: '   ' })).toBe(false);
  });

  it('the screen gates sending on it, swaps the composer for Back to today, and spends nothing', () => {
    const screen = readFileSync(join(__dirname, '../src/app/personal/ask.tsx'), 'utf8');
    expect(screen).toMatch(
      /if \(!mayAsk\(\{ readOnly, thinking: chat\.thinking, text \}\)\) return;/,
    );
    expect(screen).toMatch(/const canSend = mayAsk\(\{ readOnly,/);
    // The composer (and its TextInput) is only in the live branch.
    const ro = screen.indexOf('{readOnly ? (\n          <View');
    const live = screen.indexOf('<TextInput', ro);
    expect(ro).toBeGreaterThan(-1);
    expect(screen.slice(ro, live)).toMatch(/backToToday/);
    // A past answer card gets no ad and no paid re-export, and its chips ask again today.
    const card = screen.slice(
      screen.indexOf('{readOnly ? ('),
      screen.indexOf(') : (', screen.indexOf('{readOnly ? (')),
    );
    expect(card).toMatch(/readOnly\s/);
    expect(card).toMatch(/onChip=\{askAgainToday\}/);
    expect(card).not.toMatch(/onWatchAd|onShareAgain/);
  });
});
