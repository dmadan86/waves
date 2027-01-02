/**
 * Ask Waves, the pure half: the routing rule (phone first, AI last), the
 * cards each free intent draws from local data, the chips (top row, follow-ups,
 * nearest-on-no-match) and the history kept on the phone.
 */

import { describe, expect, it, vi } from 'vitest';

import type { PersonalBudget, PersonalTxn } from '@waves/core';

import { STRINGS_BY_LANGUAGE } from '../src/i18n';
import {
  actionCard,
  answerRequest,
  peopleLines,
  percentChange,
  type AskData,
} from '../src/lib/ask/answer';
import {
  followUpsFor,
  freeCatalog,
  homeChipParams,
  homeChipRequest,
  topChips,
} from '../src/lib/ask/chips';
import { personalRecordResponse } from '../src/lib/voiceAgentPlan';
import {
  capMessages,
  MAX_MESSAGES,
  mergeLoaded,
  nextTurn,
  parseChat,
} from '../src/lib/ask/history';
import {
  baseQuery,
  findGroupName,
  intentOf,
  nearestChips,
  readAction,
  readQuestion,
  routeAsk,
} from '../src/lib/ask/route';
import type { AskMessage, AskRequest } from '../src/lib/ask/types';
import { chooseChatChips } from '../src/lib/askChips';
import type { AnswerGroupInput } from '../src/lib/assistantAnswers';

vi.mock('react-native', () => ({}));
vi.mock('expo-localization', () => ({ getLocales: () => [{ languageCode: 'en' }] }));

const TODAY = '2026-10-19';
const t = STRINGS_BY_LANGUAGE.en;
const s = t.askChat;

function txn(over: Partial<PersonalTxn>): PersonalTxn {
  return {
    id: 't',
    kind: 'expense',
    amount: 10000n,
    date: TODAY,
    currency: 'INR',
    category: 'food',
    note: null,
    loanId: null,
    recurringId: null,
    ...over,
  };
}

const goa: AnswerGroupInput = {
  id: 'g-goa',
  name: 'Goa trip',
  archived: false,
  myMemberIds: ['m-me'],
  expenses: [
    {
      id: 'e1',
      deleted: false,
      description: 'Cab to airport',
      notes: null,
      payee: null,
      category: 'travel',
      categoryLabel: null,
      date: '2026-10-12',
      currency: 'INR',
      shares: [
        { memberId: 'm-me', amount: '40000' },
        { memberId: 'm-anu', amount: '40000' },
      ],
      memberNames: ['Me', 'Anu'],
    },
  ],
};

const budgets: PersonalBudget[] = [{ id: 'b1', category: 'food', limit: 500000n, currency: 'INR' }];

function data(over: Partial<AskData> = {}): AskData {
  return {
    answer: {
      today: TODAY,
      locale: 'en-IN',
      strings: t.voice,
      categoryNames: t.categories,
      data: {
        txns: [
          txn({ id: 't1', amount: 120000n, date: '2026-10-05' }),
          txn({ id: 't2', amount: 80000n, date: '2026-10-19', note: 'Swiggy' }),
          txn({ id: 't3', amount: 100000n, date: '2026-09-12' }),
          txn({ id: 't4', amount: 30000n, date: '2026-10-10', category: 'shopping' }),
        ],
        budgets,
        groups: [goa],
        catalog: [],
      },
    },
    people: [
      { key: 'p-ravi', name: 'Ravi', currency: 'INR', net: 50000n },
      { key: 'p-anu', name: 'Anu', currency: 'INR', net: -20000n },
      { key: 'p-sam', name: 'Sam', currency: 'INR', net: 0n },
    ],
    groupNets: [
      { groupName: 'Goa trip', currency: 'INR', net: 40000n },
      { groupName: 'Goa trip', currency: 'INR', net: -10000n },
    ],
    groupNames: ['Goa trip', 'Flat'],
    bills: [
      {
        key: 'r2',
        title: 'Netflix',
        date: '2026-10-25',
        inDays: 6,
        amount: 64900n,
        currency: 'INR',
      },
      {
        key: 'r1',
        title: 'Rent',
        date: '2026-10-20',
        inDays: 1,
        amount: 2000000n,
        currency: 'INR',
      },
    ],
    strings: s,
    ...over,
  };
}

describe('routeAsk: phone first, AI last', () => {
  const free = { today: TODAY, isPro: false, groupNames: ['Goa trip'] };
  const pro = { ...free, isPro: true };

  it('answers the free catalog on the phone for free and Pro alike', () => {
    const cases: [string, string][] = [
      ['how much did I spend this month', 'total'],
      ['how much did I spend on food this month', 'category'],
      ['where did my money go this month', 'where'],
      ['how much food budget is left', 'budgetLeft'],
      ['what was my biggest expense this month', 'biggest'],
      ['how many expenses this week', 'count'],
      ['who owes me', 'whoOwesMe'],
      ['do I owe Ravi', 'doIOwe'],
      ["what's my balance in Goa trip", 'groupBalance'],
      ['what bills are due', 'upcoming'],
      ['how much did I spend yesterday', 'day'],
      ['how much did I spend at Swiggy', 'merchant'],
      ['how much did I spend with Anu', 'withPerson'],
      ['how much did I spend in Goa trip', 'groupSpend'],
    ];
    for (const [question, intent] of cases) {
      for (const ctx of [free, pro]) {
        const route = routeAsk(question, ctx);
        expect(route, question).toMatchObject({ source: 'phone', intent });
      }
    }
  });

  it('sends a compare to the model on free and Pro alike (the server charges it)', () => {
    for (const ctx of [free, pro]) {
      expect(routeAsk('how much did I spend this month vs last month', ctx)).toEqual({
        source: 'ai',
      });
    }
  });

  it('sends what the phone cannot read to the model on every plan, never an upsell', () => {
    for (const ctx of [free, pro]) {
      expect(routeAsk('am I saving enough for a house', ctx)).toEqual({ source: 'ai' });
    }
  });

  it('answers a bare category word on the phone, as the spend on it this month', () => {
    for (const word of ['Rent', 'food', 'electricity']) {
      const route = routeAsk(word, free);
      expect(route, word).toMatchObject({ source: 'phone', intent: 'category' });
      expect(route.source === 'phone' && route.request.kind === 'spend').toBe(true);
    }
    // A figure is an expense being added; an unknown word still goes to the model.
    expect(readQuestion('rent 15000', TODAY)).toBeNull();
    expect(routeAsk('hello there', free)).toEqual({ source: 'ai' });
  });

  it('keeps a group named after a category a group to make, not a spend answer', () => {
    for (const said of ['create group food', 'make group food', 'new group food']) {
      expect(routeAsk(said, free), said).toMatchObject({
        source: 'action',
        action: { kind: 'createGroup' },
      });
    }
  });

  it('never reads an expense being added as a question', () => {
    expect(readQuestion('spent 500 on lunch', TODAY)).toBeNull();
  });

  it('finds a group name as a whole word, longest first', () => {
    expect(findGroupName('balance in goa trip please', ['Goa', 'Goa trip'])).toBe('Goa trip');
    expect(findGroupName('balance in goafest', ['Goa'])).toBeNull();
  });

  it('takes "show all" as a list over the period asked', () => {
    const read = readQuestion('show all expenses last month', TODAY);
    expect(read).toMatchObject({ kind: 'list', query: { periodKey: 'lastMonth' } });
  });
});

describe('commands: read on the phone, never written from the chat', () => {
  const free = { today: TODAY, isPro: false, groupNames: ['Goa trip'] };
  const pro = { ...free, isPro: true };

  it('reads each command as its action, on free and Pro alike', () => {
    const cases: [string, string][] = [
      ['create group Goa trip with Ravi and Sam', 'createGroup'],
      ['make a new group called Flatmates', 'createGroup'],
      ['add Priya to Goa trip', 'addMember'],
      ['lunch 500 split with Ravi', 'addExpense'],
      ['add 300 petrol', 'addExpense'],
      ['spent 500 on lunch', 'addExpense'],
      ['500 for taxi in Goa trip', 'addExpense'],
      ['settle up with Ravi', 'settle'],
      ['settle 200 with Ravi', 'settle'],
      ['remind Sam', 'remind'],
      ['got 20000 salary', 'income'],
      ['received 5000 from Kumar', 'income'],
      ['electricity 2400 due on the 10th', 'bill'],
    ];
    for (const [text, kind] of cases) {
      for (const ctx of [free, pro]) {
        expect(routeAsk(text, ctx), text).toMatchObject({
          source: 'action',
          action: { kind, text },
          intent: `action:${kind}`,
        });
      }
    }
  });

  it('keeps what it understood: the group, the people, the amount', () => {
    expect(readAction('create group Goa trip with Ravi and Sam', TODAY)).toMatchObject({
      group: 'Goa trip',
      names: ['Ravi', 'Sam'],
    });
    expect(readAction('add Priya to Goa trip', TODAY, ['Goa trip'])).toMatchObject({
      group: 'Goa trip',
      names: ['Priya'],
    });
    expect(readAction('add 300 petrol', TODAY)).toMatchObject({
      amount: { minor: '30000', currency: null },
      note: 'petrol',
    });
    expect(readAction('500 for taxi in Goa trip', TODAY, ['Goa trip'])).toMatchObject({
      group: 'Goa trip',
    });
  });

  it('every catalog question stays a question', () => {
    for (const question of [
      'how much did I spend this month',
      'how much did I spend on food this month',
      'where did my money go this month',
      'how much food budget is left',
      'what was my biggest expense this month',
      'how many expenses this week',
      'who owes me',
      'do I owe Ravi',
      "what's my balance in Goa trip",
      'what bills are due',
      'how much did I spend yesterday',
      'am I settled with Ravi',
    ]) {
      expect(routeAsk(question, free).source, question).toBe('phone');
      expect(readAction(question, TODAY, ['Goa trip']), question).toBeNull();
    }
  });

  it('a question with an amount in it is never a command', () => {
    for (const question of [
      'how much did I spend on lunch 500',
      'did I add 300 petrol',
      'can you add 500 for lunch',
      'lunch 500?',
      'show me lunch 500',
    ]) {
      expect(readAction(question, TODAY), question).toBeNull();
      expect(routeAsk(question, free).source, question).not.toBe('action');
    }
  });

  it('text with no amount or no clear verb is not a command', () => {
    for (const text of ['dinner with Ravi', 'hello', 'add Ravi', 'Goa trip', 'lunch']) {
      expect(readAction(text, TODAY, ['Goa trip']), text).toBeNull();
    }
    // A group the voice screen could not find is not offered.
    expect(readAction('add Priya to Bali', TODAY, ['Goa trip'])).toBeNull();
  });

  it('scales an amount with no currency by the default one', () => {
    expect(readAction('got 20000 salary', TODAY, [], 'JPY')).toMatchObject({
      amount: { minor: '20000', currency: null },
    });
    expect(readAction('add 300 petrol', TODAY, [], 'JPY')).toMatchObject({
      amount: { minor: '300', currency: null },
    });
    expect(readAction('settle 200 with Ravi', TODAY, [], 'JPY')).toMatchObject({
      amount: { minor: '200', currency: null },
    });
    // A currency the sentence names keeps its own scale.
    expect(readAction('got 50 USD salary', TODAY, [], 'JPY')).toMatchObject({
      amount: { minor: '5000', currency: 'USD' },
    });
  });

  it('never turns a question about income into a record (#2559)', () => {
    expect(readAction('Was 5000 credited yesterday?', TODAY)).toBeNull();
    expect(readAction('was 5000 credited yesterday', TODAY)).toBeNull();
    // The voice screen's reader answers the same way: no Income card for a question.
    expect(personalRecordResponse('Was 5000 credited yesterday?', TODAY, 'INR')).toBeNull();
  });

  it('settles in the currency the sentence names, at its own scale (#2559)', () => {
    expect(readAction('settle 200 USD with Ravi', TODAY, [], 'INR')).toMatchObject({
      kind: 'settle',
      amount: { minor: '20000', currency: 'USD' },
    });
    expect(readAction('settle 200 dollars with Ravi', TODAY, [], 'JPY')).toMatchObject({
      amount: { minor: '20000', currency: 'USD' },
    });
    expect(readAction('settle 1.234 KWD with Ravi', TODAY, [], 'INR')).toMatchObject({
      amount: { minor: '1234', currency: 'KWD' },
    });
  });

  it('offers no card for an amount the currency cannot hold (#2559)', () => {
    expect(readAction('got 0.1 salary', TODAY, [], 'JPY')).toBeNull();
    expect(readAction('electricity 0.4 due on the 10th', TODAY, [], 'JPY')).toBeNull();
    expect(readAction('add 0.1 petrol', TODAY, [], 'JPY')).toBeNull();
  });

  it("keeps a three-decimal default currency's last place (#2559)", () => {
    expect(readAction('add 1.234 petrol', TODAY, [], 'KWD')).toMatchObject({
      kind: 'addExpense',
      amount: { minor: '1234', currency: null },
    });
    expect(readAction('got 1.234 salary', TODAY, [], 'KWD')).toMatchObject({
      amount: { minor: '1234', currency: null },
    });
  });

  it('a Home chip carries its request, not its translated words (#2559)', () => {
    expect(homeChipRequest(homeChipParams({ kind: 'where' }), TODAY)).toMatchObject({
      kind: 'where',
    });
    expect(homeChipRequest(homeChipParams({ kind: 'subs' }), TODAY)).toEqual({ kind: 'upcoming' });
    expect(
      homeChipRequest(homeChipParams({ kind: 'up', category: 'food', pct: 30 }), TODAY),
    ).toMatchObject({ kind: 'spend', query: { category: 'food', periodKey: 'thisMonth' } });
    expect(homeChipRequest(homeChipParams({ kind: 'biggest' }), TODAY)).toMatchObject({
      query: { metric: 'max', periodKey: 'thisMonth' },
    });
    expect(homeChipRequest(homeChipParams({ kind: 'month' }), TODAY)).toMatchObject({
      kind: 'spend',
      query: { periodKey: 'thisMonth' },
    });
    expect(homeChipRequest(homeChipParams({ kind: 'owed' }), TODAY)).toEqual({
      kind: 'owed',
      direction: 'owed',
    });
    expect(homeChipRequest({}, TODAY)).toBeNull();
  });

  it('reads income and a bill with their amount, source and due date', () => {
    expect(readAction('got 20000 salary', TODAY)).toMatchObject({
      kind: 'income',
      amount: { minor: '2000000', currency: null },
      note: 'salary',
    });
    expect(readAction('electricity 2400 due on the 10th', TODAY)).toMatchObject({
      kind: 'bill',
      amount: { minor: '240000', currency: null },
      note: 'electricity',
      // Said on the 19th: the next 10th.
      due: '2026-11-10',
    });
  });

  it('a question about dues stays the upcoming question', () => {
    for (const question of [
      "what's due",
      'what bills are due',
      'upcoming dues',
      'what is due on the 10th',
      'is electricity 2400 due on the 10th?',
    ]) {
      expect(routeAsk(question, free), question).toMatchObject({
        source: 'phone',
        intent: 'upcoming',
      });
    }
  });

  it('the card says what was understood and carries the sentence', () => {
    const money = (minor: bigint, currency: string): string => `${currency} ${minor / 100n}`;
    const card = (text: string) =>
      actionCard(readAction(text, TODAY, ['Goa trip'])!, s, money, 'INR');
    expect(card('create group Goa trip with Ravi and Sam')).toEqual({
      kind: 'action',
      action: 'createGroup',
      text: 'Create the group Goa trip with Ravi and Sam',
      heard: 'create group Goa trip with Ravi and Sam',
    });
    expect(card('add Priya to Goa trip')).toMatchObject({ text: 'Add Priya to Goa trip' });
    expect(card('add 300 petrol')).toMatchObject({ text: 'Add INR 300 for petrol' });
    expect(card('500 for taxi in Goa trip')).toMatchObject({
      text: 'Add INR 500 for taxi in Goa trip',
    });
    expect(card('settle up with Ravi')).toMatchObject({ text: 'Settle up with Ravi' });
    expect(card('remind Sam')).toMatchObject({ text: 'Remind Sam to pay you back' });
    expect(card('got 20000 salary')).toMatchObject({
      action: 'income',
      text: 'Add income INR 20000 from salary',
      heard: 'got 20000 salary',
    });
    expect(
      actionCard(
        readAction('electricity 2400 due on the 10th', TODAY)!,
        s,
        money,
        'INR',
        (iso) => `on ${iso}`,
      ),
    ).toMatchObject({
      action: 'bill',
      text: 'Add a bill: electricity INR 2400 due on 2026-11-10',
    });
  });
});

describe('answerRequest: one card per intent, from local data', () => {
  it('total: my personal spend plus my group share, with the change on last month', () => {
    const card = answerRequest({ kind: 'spend', query: baseQuery(TODAY) }, data());
    expect(card.kind).toBe('total');
    if (card.kind !== 'total') return;
    // 1200 + 800 + 300 personal, 400 my share of the cab.
    expect(card.amounts).toEqual([{ minor: '270000', currency: 'INR' }]);
    expect(card.change).toEqual({ pct: 170, period: t.voice.sqWhenLastMonth });
  });

  it('where: a donut by category, biggest first, no zero slices', () => {
    const card = answerRequest({ kind: 'where', query: baseQuery(TODAY) }, data());
    expect(card.kind).toBe('donut');
    if (card.kind !== 'donut') return;
    expect(card.total).toEqual({ minor: '270000', currency: 'INR' });
    expect(card.slices.map((sl) => [sl.category, sl.minor])).toEqual([
      ['food', '200000'],
      ['travel', '40000'],
      ['shopping', '30000'],
    ]);
    expect(card.slices[0]!.label).toBe(t.categories.food);
  });

  it('budget left: a progress card', () => {
    const card = answerRequest(
      { kind: 'spend', query: { ...baseQuery(TODAY), metric: 'budgetLeft', category: 'food' } },
      data(),
    );
    expect(card).toMatchObject({
      kind: 'progress',
      lines: [{ currency: 'INR', limit: '500000', spent: '200000', remaining: '300000' }],
    });
  });

  it('biggest: one row, tappable to its expense', () => {
    const card = answerRequest(
      { kind: 'spend', query: { ...baseQuery(TODAY), metric: 'max' } },
      data(),
    );
    expect(card).toMatchObject({ kind: 'rows', rows: [{ id: 't1', groupId: null }] });
  });

  it('show all: every matching expense, newest first', () => {
    const card = answerRequest({ kind: 'list', query: baseQuery(TODAY) }, data());
    expect(card.kind).toBe('rows');
    if (card.kind !== 'rows') return;
    expect(card.rows.map((r) => r.id)).toEqual(['t2', 'e1', 't4', 't1']);
    expect(card.rows[1]).toMatchObject({ groupId: 'g-goa', sub: 'Goa trip' });
  });

  it('who owes me / who I owe: people lists without settled people', () => {
    expect(answerRequest({ kind: 'owed', direction: 'owed' }, data())).toMatchObject({
      kind: 'people',
      people: [{ key: 'p-ravi', net: '50000' }],
    });
    const all = answerRequest({ kind: 'owed', direction: 'all' }, data());
    expect(all.kind === 'people' && all.people.map((p) => p.key)).toEqual(['p-ravi', 'p-anu']);
    expect(answerRequest({ kind: 'owed', direction: 'owe' }, data({ people: [] }))).toEqual({
      kind: 'text',
      text: t.voice.youOweNobody,
    });
  });

  it('do I owe X: the one person, or "couldn\'t find"', () => {
    const card = answerRequest({ kind: 'person', who: 'anu' }, data());
    expect(card).toMatchObject({ kind: 'people', people: [{ key: 'p-anu', net: '-20000' }] });
    expect(card.kind === 'people' && card.text).toContain('You owe Anu');
    expect(answerRequest({ kind: 'person', who: 'Zed' }, data())).toMatchObject({ kind: 'text' });
  });

  it('group balance: my net in the group, or settled', () => {
    expect(answerRequest({ kind: 'groupBalance', group: 'goa trip' }, data())).toMatchObject({
      kind: 'total',
      amounts: [{ minor: '30000', currency: 'INR' }],
    });
    expect(answerRequest({ kind: 'groupBalance', group: 'Flat' }, data())).toMatchObject({
      kind: 'text',
      text: t.voice.ansGroupSettled.replace('{group}', 'Flat'),
    });
  });

  it('upcoming dues: a dated list, soonest first', () => {
    const card = answerRequest({ kind: 'upcoming' }, data());
    expect(card.kind === 'dated' && card.rows.map((r) => r.key)).toEqual(['r1', 'r2']);
    expect(answerRequest({ kind: 'upcoming' }, data({ bills: [] }))).toEqual({
      kind: 'text',
      text: s.noDues,
    });
  });

  it('today: a total for the day', () => {
    const card = answerRequest({ kind: 'spend', query: baseQuery(TODAY, 'today') }, data());
    expect(card).toMatchObject({ kind: 'total', amounts: [{ minor: '80000' }] });
  });

  it('nothing spent reads as a sentence, not an empty chart', () => {
    const empty = data();
    const card = answerRequest(
      { kind: 'where', query: baseQuery(TODAY, 'lastYear') },
      { ...empty, answer: { ...empty.answer, data: { ...empty.answer.data, groups: [] } } },
    );
    expect(card.kind).toBe('text');
  });
});

describe('chips', () => {
  it('the top row: this month always, dues, owed and a category that went up', () => {
    const txns = [
      txn({ id: 'a', amount: 30000n, date: '2026-10-02' }),
      txn({ id: 'b', amount: 30000n, date: '2026-10-03' }),
      txn({ id: 'c', amount: 30000n, date: '2026-10-04' }),
      txn({ id: 'd', amount: 30000n, date: '2026-09-04' }),
    ];
    const chips = chooseChatChips({
      txns,
      currency: 'INR',
      today: TODAY,
      hasRepeating: true,
      someoneOwes: true,
    });
    expect(chips.map((c) => c.kind)).toEqual(['month', 'dues', 'owed', 'up', 'where']);
    const specs = topChips(chips, TODAY, s, (key) => t.categories[key as 'food'] ?? key);
    expect(specs[3]!.label).toBe(`${t.categories.food} up 200%`);
    expect(specs[3]!.request).toMatchObject({ kind: 'spend', query: { category: 'food' } });
    expect(
      chooseChatChips({
        txns: [],
        currency: 'INR',
        today: TODAY,
        hasRepeating: false,
        someoneOwes: false,
      }),
    ).toEqual([{ kind: 'month' }]);
  });

  it('follow-ups reuse the intent with the period changed', () => {
    const request: AskRequest = { kind: 'spend', query: { ...baseQuery(TODAY), category: 'food' } };
    const chips = followUpsFor(request, TODAY, s);
    expect(chips.map((c) => c.label)).toEqual([
      s.followLastMonth,
      s.followShowAll,
      s.followAddExpense,
    ]);
    expect(chips[0]!.request).toMatchObject({
      kind: 'spend',
      query: { category: 'food', periodKey: 'lastMonth', period: { from: '2026-09-01' } },
    });
    expect(chips[1]!.request).toMatchObject({ kind: 'list', query: { category: 'food' } });
    expect(chips.length).toBeLessThanOrEqual(3);
  });

  it('follow-ups after a balance offer the other direction', () => {
    const chips = followUpsFor({ kind: 'owed', direction: 'owed' }, TODAY, s);
    expect(chips.map((c) => c.id)).toEqual(['owe', 'add']);
  });

  it('no match offers the two nearest free chips', () => {
    const catalog = freeCatalog(TODAY, s);
    expect(nearestChips('when is my rent bill', catalog).map((c) => c.id)).toEqual([
      'dues',
      'month',
    ]);
    expect(nearestChips('hello there', catalog).map((c) => c.id)).toEqual(['month', 'where']);
  });

  it('every catalog chip names a phone intent', () => {
    for (const chip of freeCatalog(TODAY, s)) expect(intentOf(chip.request)).not.toBe('compare');
  });
});

describe('history', () => {
  const q = (i: number): AskMessage => ({ id: `q${i}`, role: 'question', text: 'hi', at: i });

  it('reads a stored chat and drops what does not read', () => {
    const raw = JSON.stringify({
      chatId: 'c1',
      messages: [
        q(1),
        { id: 'bad' },
        {
          id: 'a1',
          role: 'answer',
          at: 2,
          turn: 1,
          source: 'phone',
          card: { kind: 'text', text: 'x' },
          followUps: [],
        },
      ],
    });
    const chat = parseChat(raw);
    expect(chat?.chatId).toBe('c1');
    expect(chat?.messages.map((m) => m.id)).toEqual(['q1', 'a1']);
    expect(nextTurn(chat!.messages)).toBe(2);
    expect(parseChat('not json')).toBeNull();
    expect(parseChat(null)).toBeNull();
  });

  it('keeps a command answer, and drops one that lost its sentence', () => {
    const action: AskMessage = {
      id: 'a1',
      role: 'answer',
      at: 2,
      turn: 1,
      source: 'phone',
      intent: 'action:createGroup',
      request: null,
      card: {
        kind: 'action',
        action: 'createGroup',
        text: 'Create the group Goa trip',
        heard: 'create group Goa trip',
      },
      followUps: [],
    };
    const broken = { ...action, id: 'a2', card: { kind: 'action', text: 'x' } };
    const chat = parseChat(JSON.stringify({ chatId: 'c1', messages: [q(1), action, broken] }));
    expect(chat?.messages).toEqual([q(1), action]);
  });

  it('keeps only the newest messages', () => {
    const many = Array.from({ length: MAX_MESSAGES + 5 }, (_, i) => q(i));
    expect(capMessages(many)).toHaveLength(MAX_MESSAGES);
    expect(capMessages(many)[0]!.id).toBe('q5');
    expect(nextTurn([])).toBe(1);
  });

  it('keeps a question asked before the history loaded, after the stored ones', () => {
    const a = (id: string, turn: number): AskMessage => ({
      id,
      role: 'answer',
      at: turn,
      turn,
      source: 'phone',
      intent: null,
      request: null,
      card: { kind: 'text', text: 'x' },
      followUps: [],
    });
    const stored = { chatId: 'stored', messages: [q(1), a('a1', 1), q(2), a('a2', 2)] };
    const pending = { chatId: 'pending', messages: [q(9), a('a9', 1)] };
    const merged = mergeLoaded(stored, pending);
    expect(merged.chatId).toBe('stored');
    expect(merged.messages.map((m) => m.id)).toEqual(['q1', 'a1', 'q2', 'a2', 'q9', 'a9']);
    expect(nextTurn(merged.messages)).toBe(4);
    // Nothing pending, or the pending chat is the stored one: the stored chat as is.
    expect(mergeLoaded(stored, null)).toBe(stored);
    expect(mergeLoaded(stored, { chatId: 'p', messages: [] })).toBe(stored);
    expect(mergeLoaded(stored, { ...stored })).toBe(stored);
  });
});

describe('helpers', () => {
  it('percentChange needs a base', () => {
    expect(percentChange(150n, 100n)).toBe(50);
    expect(percentChange(50n, 0n)).toBeNull();
  });
  it('peopleLines sorts by size and drops zero', () => {
    expect(
      peopleLines(
        [
          { key: 'a', name: 'A', currency: 'INR', net: 10n },
          { key: 'b', name: 'B', currency: 'INR', net: -30n },
          { key: 'c', name: 'C', currency: 'INR', net: 0n },
        ],
        'all',
      ).map((p) => p.key),
    ).toEqual(['b', 'a']);
  });
});
