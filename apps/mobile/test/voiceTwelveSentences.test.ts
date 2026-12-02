import { afterEach, describe, expect, it, vi } from 'vitest';

import { explainLocalParse, parseLocally, type FastPathContext } from '../src/lib/voiceFastPath';

/**
 * Twelve sentences the owner listed. The on-device fast path must never save one
 * of them wrong: each it cannot read exactly goes to the agent (or the review),
 * and the one it can ("Yesterday's dinner was 2,400") is read with its date.
 */
const people = [
  { id: 'm-me', name: 'Madan', isMe: true },
  { id: 'm-mk', name: 'Madan Kumar' },
  { id: 'm-ravi', name: 'Ravi' },
  { id: 'm-john', name: 'John' },
];
const office: FastPathContext = {
  groups: [{ id: 'g-office', name: 'Office' }],
  currentGroupId: 'g-office',
  membersByGroup: { 'g-office': people },
  contacts: [{ id: 'c-ravi', name: 'Ravi', balances: [50_000n] }],
  now: new Date(2026, 9, 21, 12),
};
const verdict = (text: string) => explainLocalParse(parseLocally(text, office), office);

describe('the twelve sentences on the fast path', () => {
  it.each([
    ['I paid 1,200 for dinner, everyone except Ravi.', 'dropped-words'],
    ['John paid 500 for me.', 'third-party-payer'],
    ['Coffee was 250. Actually, make it 350.', 'dropped-words'],
    ['Paid 500 for petrol and 200 for coffee.', 'many-items'],
    ['Split 1,000 between us, but John only pays 200.', 'amount-ambiguous'],
    ['Madan paid 500 rupees.', 'third-party-payer'],
    ['Lunch was 50 dollars.', 'amount-ambiguous'],
    ['Ravi returned 500 to me.', 'money-movement'],
    ['I paid for the kids as well.', 'no-intent'],
    ['Coffee, same people as yesterday.', 'no-intent'],
    ['Delete the expense I just added.', 'dropped-words'],
  ])('%s goes to the agent (%s)', (text, reason) => {
    expect(verdict(text)).toEqual({ confident: false, reason });
  });

  afterEach(() => vi.useRealTimers());

  it("reads Yesterday's dinner was 2,400 exactly: dated yesterday, described dinner", () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 9, 21, 12) });
    const local = parseLocally("Yesterday's dinner was 2,400.", office);
    expect(explainLocalParse(local, office).confident).toBe(true);
    expect(local.parse.expenseDate).toBe('2026-10-20');
    expect(local.parse.items.map((item) => [item.amountMajor, item.note])).toEqual([
      [2400, 'dinner'],
    ]);
  });
});
