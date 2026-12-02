import { describe, expect, it } from 'vitest';

import {
  companyVoiceLine,
  parseCompanyVoice,
  planCompanyVoice,
  type CompanyVoiceContext,
  type CompanyVoiceStrings,
} from '../src/lib/voiceCompanyAction';

const TODAY = '2026-12-02';
const PEOPLE = [
  { id: 'm1', name: 'Ravi Kumar' },
  { id: 'm2', name: 'Suresh' },
  { id: 'm3', name: 'Kumar' },
];
const ctx = (over: Partial<CompanyVoiceContext> = {}): CompanyVoiceContext => ({
  today: TODAY,
  currency: 'INR',
  isOwner: true,
  entryPeople: PEOPLE,
  attendancePeople: PEOPLE,
  ...over,
});

describe('parseCompanyVoice', () => {
  it('reads kind, amount, person and day', () => {
    expect(parseCompanyVoice('advance 2000 to Ravi', TODAY)).toEqual({
      type: 'add_company_entry',
      kind: 'advance',
      amount: '2000',
      heard: 'Ravi',
      date: TODAY,
    });
    expect(parseCompanyVoice('bata 300 for Kumar yesterday', TODAY)).toMatchObject({
      kind: 'allowance',
      amount: '300',
      heard: 'Kumar',
      date: '2026-12-01',
    });
    expect(parseCompanyVoice('pay wages 12000 to Suresh', TODAY)).toMatchObject({
      kind: 'wages',
      amount: '12000',
      heard: 'Suresh',
    });
  });
  it('reads attendance, with or without a day', () => {
    expect(parseCompanyVoice('mark Ravi present', TODAY)).toMatchObject({
      type: 'set_attendance',
      status: 'present',
      heard: 'Ravi',
    });
    expect(parseCompanyVoice('Kumar half day', TODAY)).toMatchObject({
      status: 'half',
      heard: 'Kumar',
    });
    expect(parseCompanyVoice('Suresh absent yesterday', TODAY)).toMatchObject({
      status: 'absent',
      heard: 'Suresh',
      date: '2026-12-01',
    });
  });
  it('leaves an ordinary expense and a gift alone', () => {
    expect(parseCompanyVoice('diesel 2200', TODAY)).toBeNull();
    expect(parseCompanyVoice('present for the client 2000', TODAY)).toBeNull();
  });
  it('keeps a missing amount so the card can ask', () => {
    expect(parseCompanyVoice('advance for Ravi', TODAY)).toMatchObject({ amount: null });
  });
});

describe('planCompanyVoice', () => {
  const plan = (say: string, c = ctx()) => {
    const intent = parseCompanyVoice(say, TODAY);
    if (!intent) throw new Error('not parsed');
    return planCompanyVoice(intent, c);
  };
  it('confirms a resolved person with the exact amount', () => {
    expect(plan('advance 2000 to Suresh')).toEqual({
      status: 'confirm',
      write: {
        type: 'add_company_entry',
        kind: 'advance',
        memberId: 'm2',
        name: 'Suresh',
        amount: 200000n,
        date: TODAY,
      },
    });
    expect(plan('Suresh absent yesterday')).toMatchObject({
      status: 'confirm',
      write: { type: 'set_attendance', status: 'absent', memberId: 'm2', date: '2026-12-01' },
    });
  });
  it('asks when the name is unknown, shared or missing', () => {
    expect(plan('advance 2000 to Zubair')).toMatchObject({ status: 'ask', reason: 'unknown' });
    expect(plan('advance 2000 to Kumar')).toMatchObject({ status: 'ask', reason: 'which' });
    expect(plan('advance 2000')).toMatchObject({ status: 'ask', reason: 'who' });
  });
  it('asks when the amount is missing', () => {
    expect(plan('advance for Suresh')).toMatchObject({ status: 'ask', reason: 'amount' });
  });
  it('never lets a manager record wages', () => {
    expect(plan('wages 5000 to Suresh', ctx({ isOwner: false }))).toEqual({
      status: 'ask',
      reason: 'ownerOnly',
    });
  });
  it('only offers the people it was given', () => {
    expect(plan('advance 2000 to Suresh', ctx({ entryPeople: [] }))).toMatchObject({
      status: 'ask',
      reason: 'unknown',
    });
  });
});

describe('companyVoiceLine', () => {
  const strings: CompanyVoiceStrings = {
    entryCard: '{kind} {amount} to {name}, {when}',
    attendanceCard: '{name}: {status}, {when}',
    whenToday: 'today',
    whenYesterday: 'yesterday',
    askAmount: 'How much?',
    askWho: 'Who?',
    askUnknown: 'No {name}',
    askWhich: 'Which: {names}',
    ownerOnly: 'Owner only',
  };
  const input = {
    today: TODAY,
    strings,
    kindLabel: { advance: 'Advance', wages: 'Wages', allowance: 'Bata' },
    statusLabel: { present: 'Present', half: 'Half day', absent: 'Absent' },
    money: (m: bigint) => `₹${Number(m) / 100}`,
    fill: (t: string, v: Record<string, string>) => t.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? ''),
  };
  it('names the kind, the person and the day', () => {
    const p = planCompanyVoice(parseCompanyVoice('advance 2000 to Ravi Kumar', TODAY)!, ctx());
    expect(companyVoiceLine(p, input)).toBe('Advance ₹2000 to Ravi Kumar, today');
    const a = planCompanyVoice(parseCompanyVoice('Suresh absent yesterday', TODAY)!, ctx());
    expect(companyVoiceLine(a, input)).toBe('Suresh: Absent, yesterday');
  });
  it('asks which one with the names', () => {
    const p = planCompanyVoice(parseCompanyVoice('advance 2000 to Kumar', TODAY)!, ctx());
    expect(companyVoiceLine(p, input)).toMatch(/^Which: /);
  });
});
