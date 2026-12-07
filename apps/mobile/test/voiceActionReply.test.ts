import { describe, expect, it, vi } from 'vitest';

import type { VoiceAgentAction } from '@waves/core';

import { STRINGS_BY_LANGUAGE } from '@/i18n';
import {
  actionLabel,
  applyGroupEdit,
  resolveGroupPeople,
  joinNames,
  personCandidates,
  personView,
  replyAfter,
  replyBefore,
  type ActionLabelStrings,
  type ReplyStrings,
} from '@/lib/voiceAgentListPure';
import type { AgentLocalData } from '@/lib/voiceAgentPlan';

vi.mock('react-native', () => ({}));
vi.mock('expo-localization', () => ({ getLocales: () => [{ languageCode: 'en' }] }));

const v = STRINGS_BY_LANGUAGE.en.voiceScreen;
const vv = STRINGS_BY_LANGUAGE.en.voice;
const labels: ActionLabelStrings = {
  createGroup: v.actCreateGroup,
  addExpense: v.addExpense,
  recordPayment: v.actRecordPayment,
  remind: v.actRemind,
  addPerson: v.actAddPerson,
  save: v.actSave,
  doAll: vv.actDoAll,
  none: v.actNone,
};
const replies: ReplyStrings = {
  createGroup: v.replyCreateGroup,
  createGroupSolo: v.replyCreateGroupSolo,
  one: v.replyOne,
  many: vv.replyMany,
  and: v.replyAnd,
  doneGroup: v.doneGroup,
  doneExpense: v.doneExpense,
  donePayment: v.donePayment,
  doneMany: vv.doneMany,
  done: v.doneGeneric,
};

const group: VoiceAgentAction = {
  type: 'create_group',
  name: 'testing 1',
  currency: 'INR',
  groupType: 'other',
  memberNames: ['Joseph', 'Vivian Anthony'],
} as VoiceAgentAction;
const expense = {
  type: 'add_expense',
  groupId: 'g1',
  amountMinor: '100',
  currency: 'INR',
  description: 'Tea',
  paidByMemberId: 'm1',
  split: { mode: 'equal', shares: [{ memberId: 'm1' }] },
} as VoiceAgentAction;
const settle = {
  type: 'record_settlement',
  groupId: 'g1',
  fromMemberId: 'm1',
  toMemberId: 'm2',
  amountMinor: '100',
  currency: 'INR',
} as VoiceAgentAction;

const local: AgentLocalData = {
  groups: [
    {
      id: 'g1',
      name: 'Goa trip',
      currency: 'INR',
      members: [
        { id: 'm0', name: 'Madan', isViewer: true },
        { id: 'm1', name: 'Joseph Mathew', isViewer: false },
        { id: 'm2', name: 'Vivian Anthony', isViewer: false },
      ],
    },
    {
      id: 'g2',
      name: 'Office',
      currency: 'INR',
      members: [{ id: 'm3', name: 'Joseph Dsouza', isViewer: false }],
    },
  ],
} as AgentLocalData;

describe('actionLabel', () => {
  it('names the single action', () => {
    expect(actionLabel('en', [group], labels)).toBe('Create group');
    expect(actionLabel('en', [expense], labels)).toBe('Add expense');
    expect(actionLabel('en', [settle], labels)).toBe('Record payment');
  });
  it('counts several', () => {
    expect(actionLabel('en', [group, expense, settle], labels)).toBe('Do all 3');
  });
  it('is the hint when empty', () => {
    expect(actionLabel('en', [], labels)).toBe('Nothing to do yet');
  });
});

describe('replies', () => {
  it('says what a group create will do', () => {
    expect(replyBefore('en', [group], replies)).toBe(
      "I'll create testing 1 with Joseph and Vivian Anthony, in ₹ INR.",
    );
  });
  it('drops the people when there are none', () => {
    expect(replyBefore('en', [{ ...group, memberNames: [] } as VoiceAgentAction], replies)).toBe(
      "I'll create testing 1, in ₹ INR.",
    );
  });
  it('counts several actions, singular and plural', () => {
    expect(replyBefore('en', [group, expense], replies)).toBe("I'll do 2 things:");
    expect(replyBefore('en', [], replies)).toBeNull();
  });
  it('offers the right next steps after', () => {
    expect(replyAfter('en', [group], replies)).toEqual({
      text: 'Done — testing 1 is ready.',
      steps: ['addFirstExpense'],
    });
    expect(replyAfter('en', [expense], replies).steps).toEqual(['addAnother']);
    expect(replyAfter('en', [group, expense], replies).text).toBe('Done — 2 things done.');
  });
  it('joins names', () => {
    expect(joinNames(['A', 'B', 'C'], 'and')).toBe('A, B and C');
  });
});

describe('people matching', () => {
  it('finds a known person by first name, with where from', () => {
    const found = personCandidates('Joseph', local);
    expect(found.map((c) => c.name)).toEqual(['Joseph Mathew', 'Joseph Dsouza']);
    expect(found[0]?.from).toBe('Goa trip');
  });
  it('ignores the reader', () => {
    expect(personCandidates('Madan', local)).toEqual([]);
  });
  it('shows from-group or new', () => {
    const s = { from: v.personFrom, isNew: v.personNew };
    const found = personCandidates('Joseph', local);
    expect(personView('Joseph', found, 0, s)).toMatchObject({
      name: 'Joseph Mathew',
      note: 'from Goa trip',
    });
    expect(personView('Joseph', found, null, s)).toMatchObject({ name: 'Joseph', note: 'new' });
  });
  it('applies picks and currency to the action', () => {
    const picked = applyGroupEdit(
      group as Extract<VoiceAgentAction, { type: 'create_group' }>,
      { currency: 'USD', picks: { 0: 1 } },
      local,
    );
    expect(picked.currency).toBe('USD');
    expect(picked.memberNames).toEqual(['Joseph Dsouza', 'Vivian Anthony']);
  });
  it('adds a known account as itself, a placeholder with its contact, a new name bare', () => {
    const withAccount: AgentLocalData = {
      groups: [
        ...local.groups,
        {
          id: 'g3',
          name: 'Flat',
          currency: 'INR',
          members: [
            { id: 'm4', name: 'Salath Joseph', isViewer: false, profileId: 'p1' },
            { id: 'm5', name: 'Asha', isViewer: false, phone: '+919500000002' },
          ],
        },
      ],
    } as AgentLocalData;
    const people = resolveGroupPeople(['Salath Joseph', 'Asha', 'Zed'], undefined, withAccount);
    expect(people[0]).toMatchObject({ name: 'Salath Joseph', profileId: 'p1' });
    expect(people[1]).toMatchObject({ name: 'Asha', profileId: null, phone: '+919500000002' });
    expect(people[2]).toMatchObject({ name: 'Zed', profileId: null, email: null, phone: null });
    // "New person" stays a bare placeholder even when a match exists.
    const fresh = resolveGroupPeople(['Salath Joseph'], { picks: { 0: null } }, withAccount);
    expect(fresh[0]).toMatchObject({ name: 'Salath Joseph', profileId: null });
  });
});
