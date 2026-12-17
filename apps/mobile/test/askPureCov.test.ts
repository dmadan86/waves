import { describe, expect, it } from 'vitest';
import { scopeGroups, scopeKey } from '../src/lib/ask/scope';
import { capMessages, historyKey, mergeLoaded, nextTurn, parseChat } from '../src/lib/ask/history';
import {
  dayStorageKey,
  dayOfStorageKey,
  isKeptDay,
  mayAsk,
  shouldTurnDay,
} from '../src/lib/ask/sessions';

const question = (id: string) => ({ id, at: 1, role: 'question' as const, text: id });
const answer = (id: string, turn: number) => ({
  id,
  at: 2,
  role: 'answer' as const,
  turn,
  source: 'local',
  card: { kind: 'text' as const, text: id },
  followUps: [],
});

describe('Ask scope and history', () => {
  it('isolates spaces and keeps stable personal keys', () => {
    const groups = [
      { id: 'p', type: 'group' },
      { id: 'f', type: 'home' },
      { id: 'c', type: 'company' },
    ];
    expect(scopeKey(undefined)).toBe('personal');
    expect(scopeKey('f')).toBe('f');
    expect(scopeGroups(undefined, groups).map((g) => g.id)).toEqual(['p']);
    expect(scopeGroups('f', groups).map((g) => g.id)).toEqual(['f']);
  });
  it('rejects malformed stored chats, filters invalid messages, and bounds history', () => {
    expect(historyKey('u')).toBe('waves.askChat:u');
    expect(parseChat(null)).toBeNull();
    expect(parseChat('{')).toBeNull();
    const parsed = parseChat(
      JSON.stringify({ chatId: 'c', messages: [question('ok'), { id: 1 }] }),
    );
    expect(parsed?.messages).toEqual([question('ok')]);
    expect(capMessages(Array.from({ length: 65 }, (_, i) => question(String(i))))).toHaveLength(60);
  });
  it('merges fresh pending messages and offsets answer turns without duplicating ids', () => {
    const loaded = { chatId: 'loaded', messages: [question('q'), answer('a', 1)] };
    expect(nextTurn(loaded.messages as never)).toBe(2);
    expect(
      mergeLoaded(
        loaded as never,
        { chatId: 'pending', messages: [answer('a', 1), question('q2'), answer('a2', 1)] } as never,
      ).messages,
    ).toEqual([question('q'), answer('a', 1), question('q2'), answer('a2', 2)]);
    expect(
      mergeLoaded(loaded as never, { chatId: 'loaded', messages: [question('x')] } as never),
    ).toBe(loaded);
  });
});

describe('Ask sessions', () => {
  it('round trips scoped keys and enforces day and send guards', () => {
    const key = dayStorageKey('owner', '2026-12-17', 'family');
    expect(dayOfStorageKey('owner', key, 'family')).toBe('2026-12-17');
    expect(dayOfStorageKey('other', key, 'family')).toBeNull();
    expect(isKeptDay('2026-12-04', '2026-12-17')).toBe(true);
    expect(isKeptDay('2026-12-03', '2026-12-17')).toBe(false);
    expect(mayAsk({ readOnly: false, thinking: false, text: ' hi ' })).toBe(true);
    expect(mayAsk({ readOnly: true, thinking: false, text: 'hi' })).toBe(false);
    expect(mayAsk({ readOnly: false, thinking: true, text: 'hi' })).toBe(false);
    expect(shouldTurnDay('2026-12-16', '2026-12-17', false)).toBe(true);
    expect(shouldTurnDay('2026-12-16', '2026-12-17', true)).toBe(false);
  });
});
