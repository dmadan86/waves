import { describe, expect, it } from 'vitest';

import { equalShares, memberNameFrom, planExpense } from './logic.ts';

const members = [
  { id: 'm-me', name: 'Madan' },
  { id: 'm-sam', name: 'Sam' },
  { id: 'm-priya', name: 'Priya' },
];

describe('planExpense', () => {
  it('reads "I paid $300 for Airbnb" as 300 USD paid by the sender, split among everyone', () => {
    const plan = planExpense('I paid $300 for Airbnb', members, 'm-me');
    expect(plan).toMatchObject({
      kind: 'expense',
      amountMinor: 30000n,
      currency: 'USD',
      description: 'Airbnb',
      payerId: 'm-me',
    });
    expect(plan.kind === 'expense' && [...plan.participantIds].sort()).toEqual([
      'm-me',
      'm-priya',
      'm-sam',
    ]);
  });

  it('leaves the currency to the group when the text names none', () => {
    const plan = planExpense('I paid 300 for airbnb', members, 'm-me');
    expect(plan).toMatchObject({ kind: 'expense', amountMinor: 30000n, currency: null });
  });

  it('splits only with the people named, and keeps the sender in', () => {
    const plan = planExpense('dinner 1200 split with Sam and Priya', members, 'm-me');
    expect(plan.kind).toBe('expense');
    if (plan.kind !== 'expense') return;
    expect(plan.amountMinor).toBe(120000n);
    expect([...plan.participantIds].sort()).toEqual(['m-me', 'm-priya', 'm-sam']);
  });

  it('lets somebody else be the payer', () => {
    const plan = planExpense('Sam paid 50 pounds for taxi', members, 'm-me');
    expect(plan).toMatchObject({
      kind: 'expense',
      payerId: 'm-sam',
      currency: 'GBP',
      amountMinor: 5000n,
    });
  });

  it('ignores chat that is not an expense', () => {
    for (const line of [
      'hello everyone how are you',
      'see you at 5',
      'meet at 7pm for dinner',
      'can you pay 300?',
      'I have 3 dogs',
      '',
    ]) {
      expect(planExpense(line, members, 'm-me').kind).toBe('ignore');
    }
  });

  it('treats "$10 each" as a share, so the bill is per person times the people', () => {
    expect(planExpense('lunch $10 each', members, 'm-me')).toMatchObject({
      kind: 'expense',
      amountMinor: 3000n,
    });
  });

  it('does not record repayments or a stray "for"', () => {
    expect(planExpense('Sam paid me back 500', members, 'm-me').kind).toBe('ignore');
    expect(planExpense('wait for 5 minutes', members, 'm-me').kind).toBe('ignore');
  });

  it('asks instead of guessing when a named person is not in the chat yet', () => {
    const plan = planExpense('dinner 900 split with Zed', members, 'm-me');
    expect(plan.kind).toBe('ask');
    expect(plan.kind === 'ask' && plan.text).toContain('Zed');
  });

  it('refuses two amounts in one line and huge amounts', () => {
    expect(planExpense('what is 2+2 paid', members, 'm-me').kind).not.toBe('expense');
    expect(planExpense('I paid 20000000 for a yacht', members, 'm-me').kind).toBe('ask');
  });
});

describe('equalShares / memberNameFrom', () => {
  it('shares always add up to the amount', () => {
    const shares = equalShares(10000n, 'USD', ['a', 'b', 'c'], 'seed');
    expect([...shares.values()].reduce((a, b) => a + b, 0n)).toBe(10000n);
  });

  it('turns a Telegram profile into a short single-line name', () => {
    expect(memberNameFrom({ first_name: 'Ana', last_name: 'Li', username: 'x' })).toBe('Ana Li');
    expect(memberNameFrom({ first_name: 'A\nB'.repeat(30) }).length).toBeLessThanOrEqual(40);
    expect(memberNameFrom({})).toBe('Friend');
  });
});
