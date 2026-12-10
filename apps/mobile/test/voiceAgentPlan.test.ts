import { describe, expect, it } from 'vitest';
import { VOICE_AGENT_SCHEMA_VERSION, type VoiceAgentResponse } from '@waves/core';

import {
  billWriteFromAction,
  expenseWriteFromAction,
  incomeWriteFromAction,
  personalRecordResponse,
  planVoiceAgentActions,
  quotaLeft,
  type AgentLocalData,
  type VoiceAgentText,
} from '@/lib/voiceAgentPlan';
import { resultFromError } from '@/lib/voiceAgentPure';

const text: VoiceAgentText = {
  add: 'Add {amount}',
  paid: '{name} paid',
  you: 'You',
  splitEqual: 'split equally with {names}',
  splitJustPayer: 'not split',
  splitExact: 'split by amounts: {parts}',
  splitPercent: 'split by percent: {parts}',
  splitShares: 'split by shares: {parts}',
  justYou: 'Just for you',
  income: 'Income {amount}',
  bill: 'Bill {amount}',
  due: 'Due {date}',
  settle: '{from} paid {to} {amount}',
  remind: 'Remind {name} to settle',
  createGroup: 'Create group {name}',
  withPeople: 'with {names}',
  addMember: 'Add {name} to {group}',
  unknownGroup: 'Unknown group',
  unknownPerson: 'Unknown person',
  noRateYet: 'No rate yet',
};

const local: AgentLocalData = {
  groups: [
    {
      id: 'g1',
      name: 'Goa trip',
      currency: 'INR',
      members: [
        { id: 'm1', name: 'Madan', isViewer: true },
        { id: 'm2', name: 'Ravi', isViewer: false },
        { id: 'm3', name: 'Anu', isViewer: false },
      ],
    },
  ],
};

const quota = { used: 3, limit: 10, tier: 'free' as const };
const response = (actions: VoiceAgentResponse['actions']): VoiceAgentResponse => ({
  schemaVersion: VOICE_AGENT_SCHEMA_VERSION,
  transcript: 'dinner 500',
  actions,
  quota,
});

const dinner = {
  type: 'add_expense' as const,
  groupId: 'g1',
  description: 'Dinner',
  amountMinor: '50000',
  currency: 'INR',
  paidByMemberId: 'm1',
  split: {
    mode: 'equal' as const,
    shares: [{ memberId: 'm1' }, { memberId: 'm2' }, { memberId: 'm3' }],
  },
};

describe('planVoiceAgentActions', () => {
  it('never offers to settle or remind a rate-less debt in a converting group', () => {
    const converting: AgentLocalData = {
      groups: [
        { ...(local.groups[0] as AgentLocalData['groups'][number]), convertsToGroupCurrency: true },
      ],
    };
    const settle = {
      type: 'record_settlement' as const,
      groupId: 'g1',
      fromMemberId: 'm2',
      toMemberId: 'm1',
      amountMinor: '25000',
    };
    const plan = planVoiceAgentActions(
      response([
        { ...settle, currency: 'VND' },
        { ...settle, currency: 'INR' },
        { type: 'nudge', groupId: 'g1', toMemberId: 'm3', currency: 'VND' },
      ]),
      converting,
      text,
    );
    expect(plan.cards.map((card) => card.problem)).toEqual([true, false, true]);
    expect(plan.cards[0]?.segments).toContain('No rate yet');
    // A group that has not opted in settles every currency, as before.
    const old = planVoiceAgentActions(response([{ ...settle, currency: 'VND' }]), local, text);
    expect(old.cards[0]?.problem).toBe(false);
  });

  it('describes an equal-split expense with names, money and group', () => {
    const plan = planVoiceAgentActions(response([dinner]), local, text);
    expect(plan.cards).toHaveLength(1);
    const card = plan.cards[0];
    expect(card.problem).toBe(false);
    expect(card.segments[0]).toMatch(/^Add .*500/);
    expect(card.segments.slice(1)).toEqual([
      'Dinner',
      'Goa trip',
      'You paid',
      'split equally with Ravi, Anu',
    ]);
  });

  it('flags an unknown group or member instead of trusting the id', () => {
    const plan = planVoiceAgentActions(
      response([
        { ...dinner, groupId: 'nope' },
        { ...dinner, paidByMemberId: 'ghost' },
        { ...dinner, amountMinor: '12.5' },
      ]),
      local,
      text,
    );
    expect(plan.cards.map((card) => card.problem)).toEqual([true, true, true]);
    expect(plan.cards[0].segments).toContain('Unknown group');
  });

  it('covers settlement, nudge, personal, create group and add member', () => {
    const plan = planVoiceAgentActions(
      response([
        {
          type: 'record_settlement',
          groupId: 'g1',
          fromMemberId: 'm2',
          toMemberId: 'm1',
          amountMinor: '25000',
          currency: 'INR',
        },
        { type: 'nudge', groupId: 'g1', toMemberId: 'm3', currency: 'INR' },
        {
          type: 'add_personal',
          description: 'Coffee',
          amountMinor: '15000',
          currency: 'INR',
        },
        {
          type: 'create_group',
          name: 'Flat',
          groupType: 'home',
          currency: 'INR',
          memberNames: ['Ravi', 'Anu'],
        },
        { type: 'add_member', groupId: 'g1', name: 'Priya' },
      ]),
      local,
      text,
    );
    expect(plan.cards.every((card) => !card.problem)).toBe(true);
    expect(plan.cards[0].segments[0]).toMatch(/^Ravi paid You .*250/);
    expect(plan.cards[1].segments).toEqual(['Remind Anu to settle', 'Goa trip']);
    expect(plan.cards[2].segments[2]).toBe('Just for you');
    expect(plan.cards[3].segments).toEqual(['Create group Flat', 'INR', 'with Ravi, Anu']);
    expect(plan.cards[4].segments).toEqual(['Add Priya to Goa trip']);
  });

  it('describes uneven splits', () => {
    const plan = planVoiceAgentActions(
      response([
        {
          ...dinner,
          split: {
            mode: 'percent',
            shares: [
              { memberId: 'm1', value: '50' },
              { memberId: 'm2', value: '50' },
            ],
          },
        },
      ]),
      local,
      text,
    );
    expect(plan.cards[0].segments[4]).toBe('split by percent: You 50%, Ravi 50%');
  });

  it('carries answer, clarify and the transcript through, trimmed or null', () => {
    const plan = planVoiceAgentActions(
      { ...response([]), answer: '  Anu owes you 1,250  ', clarify: '   ' },
      local,
      text,
    );
    expect(plan.answer).toBe('Anu owes you 1,250');
    expect(plan.clarify).toBeNull();
    expect(plan.transcript).toBe('dinner 500');
  });
});

describe('expenseWriteFromAction', () => {
  const group = local.groups[0];

  it('builds an equal split whose shares add up', () => {
    const write = expenseWriteFromAction(dinner, group, 'e1', '2026-10-07');
    expect(write).not.toBeNull();
    expect(write?.amount).toBe(50000n);
    expect(write?.payers).toEqual({ m1: 50000n });
    expect(write?.expenseDate).toBe('2026-10-07');
    const total = Object.values(write?.expectedShares ?? {}).reduce((a, b) => a + b, 0n);
    expect(total).toBe(50000n);
  });

  it('keeps a third-party payer, a one-person split, an exact split and a spoken date', () => {
    const paidForMe = expenseWriteFromAction(
      {
        ...dinner,
        paidByMemberId: 'm2',
        split: { mode: 'equal' as const, shares: [{ memberId: 'm1' }] },
        date: '2026-10-06',
      },
      group,
      'e1',
      '2026-10-07',
    );
    expect(paidForMe?.payers).toEqual({ m2: 50000n });
    expect(paidForMe?.participants).toEqual(['m1']);
    expect(paidForMe?.expectedShares).toEqual({ m1: 50000n });
    expect(paidForMe?.expenseDate).toBe('2026-10-06');

    const ravi200 = expenseWriteFromAction(
      {
        ...dinner,
        amountMinor: '100000',
        split: {
          mode: 'exact' as const,
          shares: [
            { memberId: 'm1', value: '40000' },
            { memberId: 'm2', value: '20000' },
            { memberId: 'm3', value: '40000' },
          ],
        },
      },
      group,
      'e2',
      '2026-10-07',
    );
    expect(ravi200?.expectedShares).toEqual({ m1: 40000n, m2: 20000n, m3: 40000n });
  });

  it('rejects exact shares that do not add up, and unknown members', () => {
    const bad = {
      ...dinner,
      split: {
        mode: 'exact' as const,
        shares: [
          { memberId: 'm1', value: '100' },
          { memberId: 'm2', value: '100' },
        ],
      },
    };
    expect(expenseWriteFromAction(bad, group, 'e1', '2026-10-07')).toBeNull();
    expect(
      expenseWriteFromAction({ ...dinner, paidByMemberId: 'x' }, group, 'e1', '2026-10-07'),
    ).toBeNull();
    expect(expenseWriteFromAction(dinner, undefined, 'e1', '2026-10-07')).toBeNull();
  });

  it('splits by family when the agent proposes a units split', () => {
    const families = { ...group!, units: { f1: { name: 'Ravi family', members: ['m2', 'm3'] } } };
    const byFamily = { ...dinner, split: { ...dinner.split, mode: 'units' as const } };
    const write = expenseWriteFromAction(byFamily, families, 'e1', '2026-10-07');
    expect(write?.splitParams.kind).toBe('units');
    // Madan alone is one family, Ravi and Anu the other: half each.
    expect(write?.expectedShares.m1).toBe(25000n);
    expect((write?.expectedShares.m2 ?? 0n) + (write?.expectedShares.m3 ?? 0n)).toBe(25000n);
    // Without families it falls back to equal per person.
    expect(expenseWriteFromAction(byFamily, group, 'e1', '2026-10-07')?.splitParams.kind).toBe(
      'equal',
    );
  });

  it('keeps an explicit date', () => {
    const write = expenseWriteFromAction({ ...dinner, date: '2026-10-01' }, group, 'e1', 'x');
    expect(write?.expenseDate).toBe('2026-10-01');
  });
});

describe('quotaLeft', () => {
  it('never goes below zero', () => {
    expect(quotaLeft({ used: 3, limit: 10, tier: 'free' })).toEqual({
      left: 7,
      limit: 10,
      percent: 70,
      trial: false,
      until: null,
    });
    expect(quotaLeft({ used: 12, limit: 10, tier: 'free' })).toEqual({
      left: 0,
      limit: 10,
      percent: 0,
      trial: false,
      until: null,
    });
    expect(
      quotaLeft({ used: 5, limit: 20, tier: 'free', trial: true, until: '2026-11-20T00:00:00Z' }),
    ).toEqual({
      left: 15,
      limit: 20,
      percent: 75,
      trial: true,
      until: '2026-11-20T00:00:00Z',
    });
  });

  it('rounds the percentage down, and is never 0% while one command remains', () => {
    expect(quotaLeft({ used: 24, limit: 100, tier: 'free' }).percent).toBe(76);
    expect(quotaLeft({ used: 1, limit: 3, tier: 'free' }).percent).toBe(66);
    expect(quotaLeft({ used: 99, limit: 1000, tier: 'pro' }).percent).toBe(90);
    expect(quotaLeft({ used: 999, limit: 1000, tier: 'pro' }).percent).toBe(1);
    expect(quotaLeft({ used: 100, limit: 100, tier: 'pro' }).percent).toBe(0);
  });
});

describe('voice agent error mapping', () => {
  it('maps codes and statuses to typed results', () => {
    expect(resultFromError('VOICE_AGENT_QUOTA', 402)).toEqual({ kind: 'quota' });
    expect(resultFromError(null, 503)).toEqual({ kind: 'unavailable' });
    expect(resultFromError('VOICE_AGENT_CLIP_TOO_LONG', null)).toEqual({ kind: 'too-long' });
    expect(resultFromError(null, 422)).toEqual({ kind: 'nothing-heard' });
    expect(resultFromError(null, 500)).toEqual({ kind: 'error' });
  });
});

describe('personal income and bills', () => {
  const income = {
    type: 'add_income' as const,
    description: 'Kumar',
    amountMinor: '500000',
    currency: 'INR',
    category: 'inc.other',
  };
  const bill = {
    type: 'add_bill' as const,
    description: 'Electricity',
    amountMinor: '240000',
    currency: 'INR',
    dueDate: '2026-12-10',
  };

  it('plans an income card and a bill card showing the due date', () => {
    const plan = planVoiceAgentActions(response([income, bill]), local, text);
    expect(plan.cards.map((card) => card.kind)).toEqual(['add_income', 'add_bill']);
    expect(plan.cards[0]).toMatchObject({ problem: false });
    expect(plan.cards[0]!.segments[0]).toContain('Income');
    expect(plan.cards[1]!.problem).toBe(false);
    expect(plan.cards[1]!.segments.join(' ')).toMatch(/Due .*2026/);
  });

  it('flags a bad amount or due date as a problem', () => {
    const plan = planVoiceAgentActions(
      response([
        { ...income, amountMinor: '0' },
        { ...bill, dueDate: 'the 10th' },
      ]),
      local,
      text,
    );
    expect(plan.cards.map((card) => card.problem)).toEqual([true, true]);
  });

  it('writes income as an income txn with its source', () => {
    const write = incomeWriteFromAction(income, 'r1', '2026-12-02');
    expect(write).toMatchObject({ recordId: 'r1', recordKind: 'txn' });
    expect(write.data).toMatchObject({
      kind: 'income',
      amount: '500000',
      category: 'inc.other',
      note: 'Kumar',
      date: '2026-12-02',
    });
  });

  it('writes a bill as the one-off manual rule the Add reminder sheet saves', () => {
    const write = billWriteFromAction(bill, 'r2');
    expect(write).toMatchObject({ recordId: 'r2', recordKind: 'recurring' });
    expect(write.data).toMatchObject({
      txnKind: 'expense',
      amount: '240000',
      nextDate: '2026-12-10',
      anchorDate: '2026-12-10',
      endDate: '2026-12-10',
      autoPost: false,
      active: true,
      category: 'home',
    });
  });
});

describe('personalRecordResponse: income and bills read on the phone', () => {
  it('income becomes the add_income card, dated today, in the default currency', () => {
    const reply = personalRecordResponse('got 20000 salary', '2026-10-19', 'INR');
    expect(reply?.actions).toEqual([
      {
        type: 'add_income',
        description: 'salary',
        amountMinor: '2000000',
        currency: 'INR',
        category: 'inc.salary',
        date: '2026-10-19',
      },
    ]);
    expect(reply?.transcript).toBe('got 20000 salary');
    expect(reply?.schemaVersion).toBe(VOICE_AGENT_SCHEMA_VERSION);
  });

  it('a bill due later becomes the add_bill card with its next due date', () => {
    const reply = personalRecordResponse('electricity 2400 due on the 10th', '2026-10-19', 'INR');
    expect(reply?.actions).toEqual([
      {
        type: 'add_bill',
        description: 'electricity',
        amountMinor: '240000',
        currency: 'INR',
        dueDate: '2026-11-10',
      },
    ]);
  });

  it('a spoken currency and day win over the defaults', () => {
    const reply = personalRecordResponse('got 50 USD salary yesterday', '2026-10-19', 'INR');
    expect(reply?.actions[0]).toMatchObject({
      type: 'add_income',
      amountMinor: '5000',
      currency: 'USD',
      date: '2026-10-18',
    });
    expect(
      personalRecordResponse('got 20000 salary', '2026-10-19', 'JPY')?.actions[0],
    ).toMatchObject({ amountMinor: '20000', currency: 'JPY' });
  });

  it('plans like the agent would, and writes through the same helpers', () => {
    const reply = personalRecordResponse('got 20000 salary', '2026-10-19', 'INR')!;
    const plan = planVoiceAgentActions(reply, { groups: [] }, text);
    expect(plan.cards).toHaveLength(1);
    expect(plan.cards[0]!.problem).toBe(false);
    const action = reply.actions[0]!;
    if (action.type !== 'add_income') throw new Error('not income');
    expect(incomeWriteFromAction(action, 'r1', '2026-10-19').data).toMatchObject({
      kind: 'income',
    });
  });

  it('a spend, a settle or a plain expense is not a personal record', () => {
    for (const said of ['spent 500 on lunch', 'settle up with Ravi', 'lunch 500', 'hello']) {
      expect(personalRecordResponse(said, '2026-10-19', 'INR'), said).toBeNull();
    }
  });
});
