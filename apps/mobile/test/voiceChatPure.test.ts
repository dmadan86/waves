import { describe, expect, it } from 'vitest';

import type { SavedState } from '@/lib/followUpApply';
import {
  chatAgentAddsAtOnce,
  chatLanding,
  chatReducer,
  isThinking,
  lastSaved,
  needsFullVoice,
  openQuestion,
  pauseVerdict,
  PAUSE_MS,
  readSplitWith,
  routeTurn,
  SILENCE_GIVE_UP_MS,
  type ChatItem,
} from '@/lib/voiceChatPure';
import { parseVoiceExpenses } from '@/lib/voiceExpense';

const groups = [{ id: 'g1', name: 'Goa trip', currency: 'INR' }];
const parse = (text: string) => parseVoiceExpenses(text, groups);
const home = { launchGroupId: null, launchPersonal: false };

describe('chatLanding', () => {
  it('saves a named group at once', () => {
    expect(chatLanding(parse('3000 for hotel in Goa trip'), home, new Set(['g1']))).toEqual({
      kind: 'group',
      groupId: 'g1',
    });
  });
  it('uses the group the mic was opened in', () => {
    expect(
      chatLanding(
        parse('coffee 120'),
        { launchGroupId: 'g1', launchPersonal: false },
        new Set(['g1']),
      ),
    ).toEqual({ kind: 'group', groupId: 'g1' });
  });
  it('saves a Personal one to the personal ledger', () => {
    expect(
      chatLanding(parse('coffee 120'), { launchGroupId: null, launchPersonal: true }, new Set()),
    ).toEqual({ kind: 'personal' });
  });
  it('keeps a sentence from Home with no group as a draft', () => {
    expect(chatLanding(parse('coffee 120'), home, new Set(['g1']))).toEqual({ kind: 'later' });
  });
  it('keeps a group the speaker is no longer in as a draft', () => {
    expect(
      chatLanding(parse('coffee 120'), { launchGroupId: 'g1', launchPersonal: false }, new Set()),
    ).toEqual({ kind: 'later' });
  });
  it('saves several clear expenses said in one go', () => {
    const result = parse('lunch 200, taxi 300 and petrol 500');
    expect(result.parts ?? result.items).toHaveLength(3);
    expect(
      chatLanding(result, { launchGroupId: 'g1', launchPersonal: false }, new Set(['g1'])),
    ).toEqual({ kind: 'group', groupId: 'g1' });
  });
  it('keeps a split or a payer for the review', () => {
    const inGroup = { launchGroupId: 'g1', launchPersonal: false };
    expect(chatLanding(parse('dinner 900 split with Ravi'), inGroup, new Set(['g1']))).toEqual({
      kind: 'later',
    });
  });
  it('keeps no amount as a draft', () => {
    expect(
      chatLanding(
        parse('bought some coffee'),
        { launchGroupId: 'g1', launchPersonal: false },
        new Set(['g1']),
      ),
    ).toEqual({ kind: 'later' });
  });
});

describe('chatAgentAddsAtOnce', () => {
  const card = (type: string, problem = false) => ({ problem, action: { type } });
  it('saves clean expense cards', () => {
    expect(
      chatAgentAddsAtOnce({
        cards: [card('add_expense'), card('add_personal')],
        answer: null,
        clarify: null,
      }),
    ).toBe(true);
  });
  it('never saves a problem, a question, an answer or another kind', () => {
    expect(
      chatAgentAddsAtOnce({ cards: [card('add_expense', true)], answer: null, clarify: null }),
    ).toBe(false);
    expect(
      chatAgentAddsAtOnce({ cards: [card('add_expense')], answer: null, clarify: 'Which group?' }),
    ).toBe(false);
    expect(chatAgentAddsAtOnce({ cards: [card('add_expense')], answer: 'x', clarify: null })).toBe(
      false,
    );
    expect(chatAgentAddsAtOnce({ cards: [card('settle')], answer: null, clarify: null })).toBe(
      false,
    );
    expect(chatAgentAddsAtOnce({ cards: [], answer: null, clarify: null })).toBe(false);
  });
});

describe('pauseVerdict', () => {
  it('keeps listening until speech has paused long enough', () => {
    expect(pauseVerdict({ startedAt: 0, lastActivityAt: 1000, now: 1000 + PAUSE_MS - 1 })).toBe(
      'listen',
    );
    expect(pauseVerdict({ startedAt: 0, lastActivityAt: 1000, now: 1000 + PAUSE_MS })).toBe('send');
  });
  it('gives up after a long silence with nothing heard', () => {
    expect(pauseVerdict({ startedAt: 0, lastActivityAt: null, now: SILENCE_GIVE_UP_MS - 1 })).toBe(
      'listen',
    );
    expect(pauseVerdict({ startedAt: 0, lastActivityAt: null, now: SILENCE_GIVE_UP_MS })).toBe(
      'give-up',
    );
  });
});

describe('readSplitWith', () => {
  it('reads the names', () => {
    expect(readSplitWith('split with Ravi')).toBe('Ravi');
    expect(readSplitWith('No, split it with Ravi and Priya.')).toBe('Ravi and Priya');
    expect(readSplitWith('share this between me and Asha')).toBe('me and Asha');
  });
  it('ignores a sentence that only mentions splitting', () => {
    expect(readSplitWith('dinner 900 split with Ravi')).toBeNull();
    expect(readSplitWith('coffee 120')).toBeNull();
  });
});

describe('needsFullVoice', () => {
  it('sends settle and remind to the full screen', () => {
    expect(needsFullVoice('settle up with Ravi')).toBe(true);
    expect(needsFullVoice('remind Priya')).toBe(true);
  });
  it('keeps an ordinary expense in the chat', () => {
    expect(needsFullVoice('coffee 120')).toBe(false);
    expect(needsFullVoice('I paid 500 for dinner')).toBe(false);
  });
});

describe('routeTurn', () => {
  const base = {
    text: 'coffee 120',
    hasSaved: true,
    agentAsking: false,
    undoLast: false,
    reading: null,
  };
  it('answers an open agent question first', () => {
    expect(routeTurn({ ...base, agentAsking: true, undoLast: true })).toBe('answer-agent');
  });
  it('is a new turn when nothing has been saved', () => {
    expect(routeTurn({ ...base, hasSaved: false, reading: 'fields' })).toBe('new');
  });
  it('takes back the last one', () => {
    expect(routeTurn({ ...base, undoLast: true })).toBe('undo');
    expect(routeTurn({ ...base, reading: 'undo' })).toBe('undo');
  });
  it('splits, then corrects, then reads afresh', () => {
    expect(routeTurn({ ...base, text: 'split with Ravi' })).toBe('split');
    expect(routeTurn({ ...base, text: 'make it 500', reading: 'fields' })).toBe('correct');
    expect(routeTurn({ ...base, reading: 'answer' })).toBe('correct');
    expect(routeTurn(base)).toBe('new');
  });
});

const saved = (id: string): SavedState => ({
  kind: 'personal',
  id,
  groupId: null,
  description: 'Coffee',
  amount: 12000n,
  currency: 'INR',
  category: null,
  categoryStated: false,
  date: '2026-12-19',
  notes: null,
  place: null,
  location: null,
  paymentMethod: null,
  payers: null,
  hasReceipt: false,
  reimbursable: false,
  participants: [],
});

describe('chatReducer', () => {
  it('puts a turn and its reading in, then replaces the reading with the reply', () => {
    let items: ChatItem[] = chatReducer([], {
      type: 'say',
      id: 'u1',
      text: 'coffee 120',
      thinkingId: 't1',
    });
    expect(items.map((i) => i.kind)).toEqual(['you', 'thinking']);
    expect(isThinking(items)).toBe(true);
    items = chatReducer(items, {
      type: 'resolve',
      thinkingId: 't1',
      items: [
        {
          kind: 'saved',
          id: 's1',
          saved: saved('e1'),
          where: 'Personal',
          line: null,
          undone: false,
        },
      ],
    });
    expect(items.map((i) => i.kind)).toEqual(['you', 'saved']);
    expect(isThinking(items)).toBe(false);
    expect(lastSaved(items)?.id).toBe('s1');
  });
  it('updates a saved card and marks it undone', () => {
    let items: ChatItem[] = [
      { kind: 'saved', id: 's1', saved: saved('e1'), where: 'Personal', line: null, undone: false },
      { kind: 'saved', id: 's2', saved: saved('e2'), where: 'Personal', line: null, undone: false },
    ];
    items = chatReducer(items, {
      type: 'update',
      id: 's2',
      saved: { ...saved('e2'), amount: 50000n },
      line: 'Changed to ₹500 ✓',
    });
    const s2 = items[1];
    expect(s2?.kind === 'saved' && s2.saved.amount).toBe(50000n);
    expect(s2?.kind === 'saved' && s2.line).toBe('Changed to ₹500 ✓');
    items = chatReducer(items, { type: 'undone', id: 's2', undone: true });
    // A follow-up then applies to the one before.
    expect(lastSaved(items)?.id).toBe('s1');
    items = chatReducer(items, { type: 'undone', id: 's1', undone: true });
    expect(lastSaved(items)).toBeNull();
  });
  it('appends a reply whose reading is unknown', () => {
    const items = chatReducer([], {
      type: 'resolve',
      thinkingId: 'nope',
      items: [{ kind: 'reply', id: 'r1', text: 'hi' }],
    });
    expect(items).toHaveLength(1);
  });
});

describe('openQuestion', () => {
  const ask: ChatItem = { kind: 'ask', id: 'a1', text: 'Which group?', transcript: 'dinner 900' };
  it('is open while it is the newest thing Waves said', () => {
    expect(openQuestion([ask])?.id).toBe('a1');
    expect(openQuestion([ask, { kind: 'you', id: 'u1', text: 'Goa' }])?.id).toBe('a1');
  });
  it('closes once Waves has said something else', () => {
    expect(openQuestion([ask, { kind: 'reply', id: 'r1', text: 'Done' }])).toBeNull();
    expect(openQuestion([])).toBeNull();
  });
});
