/**
 * Ask Waves, one chat per space: Personal, a Family space and a Company each have their own
 * sessions and read only their own data. The pure scope rules, the per-space session storage,
 * and the wiring that keeps Personal's on-device readers off Family and Company groups.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { groupInScope, isPersonalScopeGroup, scopeGroups, scopeKey } from '../src/lib/ask/scope';
import { dayOfStorageKey, dayStorageKey } from '../src/lib/ask/sessions';
import type { AskChat } from '../src/lib/ask/types';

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

const groups = [
  { id: 'trip', type: 'trip' },
  { id: 'flat', type: 'friends' },
  { id: 'fam', type: 'home' },
  { id: 'co', type: 'company' },
  { id: 'co2', type: 'company' },
];

describe('what each scope may read', () => {
  it('Personal reads no Family or Company group', () => {
    expect(scopeGroups(undefined, groups).map((g) => g.id)).toEqual(['trip', 'flat']);
    expect(isPersonalScopeGroup('home')).toBe(false);
    expect(isPersonalScopeGroup('company')).toBe(false);
    expect(isPersonalScopeGroup('trip')).toBe(true);
  });

  it('a Family or Company chat reads that one group and nothing else', () => {
    expect(scopeGroups('fam', groups).map((g) => g.id)).toEqual(['fam']);
    expect(scopeGroups('co', groups).map((g) => g.id)).toEqual(['co']);
    expect(groupInScope('co', { id: 'co2', type: 'company' })).toBe(false);
    expect(groupInScope('co', { id: 'trip', type: 'trip' })).toBe(false);
    expect(groupInScope('fam', { id: 'co', type: 'company' })).toBe(false);
  });

  it('keys a scope by its group id, Personal as personal', () => {
    expect(scopeKey(undefined)).toBe('personal');
    expect(scopeKey('co')).toBe('co');
  });
});

const chat = (text: string): AskChat => ({
  chatId: `c-${text}`,
  messages: [{ id: `m-${text}`, role: 'question', text, at: Date.now() }],
});
const OWNER = 'user-1';
const DAY = '2026-12-12';
const FAM = '11111111-2222-4333-8444-555555555555';
const CO = '22222222-3333-4444-8555-666666666666';

describe('sessions are separate per space', () => {
  beforeEach(async () => {
    await (AsyncStorage as unknown as { clear: () => Promise<void> }).clear();
  });

  it('keeps Personal on the original key and gives each space its own', () => {
    expect(dayStorageKey(OWNER, DAY)).toBe(`waves.askDay:${OWNER}:${DAY}`);
    expect(dayStorageKey(OWNER, DAY, FAM)).toBe(`waves.askDay:${OWNER}:${FAM}:${DAY}`);
    expect(dayOfStorageKey(OWNER, dayStorageKey(OWNER, DAY, FAM))).toBeNull();
    expect(dayOfStorageKey(OWNER, dayStorageKey(OWNER, DAY, FAM), FAM)).toBe(DAY);
    expect(dayOfStorageKey(OWNER, dayStorageKey(OWNER, DAY, FAM), CO)).toBeNull();
    expect(dayOfStorageKey(OWNER, dayStorageKey(OWNER, DAY))).toBe(DAY);
  });

  it("one space's chat is never opened, listed or read by another", async () => {
    await store.saveAskDay(OWNER, DAY, chat('personal q'));
    await store.saveAskDay(OWNER, DAY, chat('family q'), FAM);
    await store.saveAskDay(OWNER, DAY, chat('company q'), CO);

    const text = (c: AskChat | null) => c?.messages.map((m) => (m as { text: string }).text);
    const newId = () => 'x';
    expect(text(await store.openAskToday(OWNER, DAY, newId))).toEqual(['personal q']);
    expect(text(await store.openAskToday(OWNER, DAY, newId, FAM))).toEqual(['family q']);
    expect(text(await store.openAskToday(OWNER, DAY, newId, CO))).toEqual(['company q']);
    expect(text(await store.readAskDay(OWNER, DAY, FAM))).toEqual(['family q']);

    for (const [space, only] of [
      [undefined, 'personal q'],
      [FAM, 'family q'],
      [CO, 'company q'],
    ] as const) {
      const listed = await store.listAskDays(OWNER, DAY, space);
      expect(
        listed.flatMap((d) => d.chat.messages.map((m) => (m as { text: string }).text)),
      ).toEqual([only]);
    }
  });

  it("deleting or clearing one space's history leaves the others", async () => {
    await store.saveAskDay(OWNER, '2026-12-10', chat('old personal'));
    await store.saveAskDay(OWNER, '2026-12-10', chat('old family'), FAM);
    await store.clearAskDays(OWNER, DAY, FAM);
    expect(await store.readAskDay(OWNER, '2026-12-10', FAM)).toBeNull();
    expect(await store.readAskDay(OWNER, '2026-12-10')).not.toBeNull();
    await store.deleteAskDay(OWNER, '2026-12-10');
    expect(await store.readAskDay(OWNER, '2026-12-10')).toBeNull();
  });

  it('a new space starts empty and does not take the old single chat', async () => {
    expect(await store.openAskToday(OWNER, DAY, () => 'x', FAM)).toBeNull();
  });

  it('the sign-out wipe takes every space', async () => {
    await store.saveAskDay(OWNER, DAY, chat('p'));
    await store.saveAskDay(OWNER, DAY, chat('f'), FAM);
    await store.forgetAskSessions(OWNER);
    expect(await store.readAskDay(OWNER, DAY)).toBeNull();
    expect(await store.readAskDay(OWNER, DAY, FAM)).toBeNull();
  });
});

describe('the screen and readers are wired to the scope', () => {
  const read = (p: string): string => readFileSync(join(__dirname, '..', p), 'utf8');

  it("Personal's chat reads balances and the answerer with Family and Company left out", () => {
    const hook = read('src/lib/ask/useAskChat.ts');
    expect(hook).toContain('useAssistantAnswerer({ personalOnly: true })');
    expect(hook).toContain('usePeopleBalances(viewerId, true)');
    expect(hook).toContain("useOwedByGroup(viewerId, 'owed', true)");
    expect(hook).toContain("useOwedByGroup(viewerId, 'owe', true)");
    expect(hook).toContain('scopeGroups(undefined');
    // A chip is Personal's own ledger: a group chat asks its words instead.
    expect(hook).toMatch(/if \(space\) \{\s+void ask\(chip\.label\)/);
    expect(hook).toMatch(/openAskToday\(viewerId, today, randomUUID, space\)/);
    expect(hook).toMatch(/saveAskDay\(viewerId, dayRef\.current, next, space\)/);
  });

  it('the screen keys the chat by space, so a switch mounts a fresh one', () => {
    const screen = read('src/app/personal/ask.tsx');
    expect(screen).toContain('key={scopeKey(space)}');
    expect(screen).toContain('<SpacePill');
    expect(screen).toContain('onSelect=');
    // One answer at a time, and the opening question never runs again on a return.
    expect(screen).toContain('locked={chat.thinking}');
    expect(screen).toContain('primed={picked === null}');
  });

  it('the answerer drops non-personal groups only when asked to', () => {
    const src = read('src/lib/useAssistantAnswerer.ts');
    expect(src).toContain('personalOnly && !isPersonalScopeGroup(group.type)');
  });
});
