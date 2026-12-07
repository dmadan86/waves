/**
 * The voice split sheet edits ONE heard expense with the add-expense split logic
 * (`lib/expenseEdit`, `@waves/core`); these pin the shares and checks it shows for a
 * draft, which split a draft keeps, and which expense "Next" moves to.
 */

import { describe, expect, it } from 'vitest';

import type { SplitParams } from '@waves/core';

import { previewShares, splitIssueFor, splitParamsFor } from '@/lib/expenseEdit';
import { SplitKind } from '@/lib/split';
import {
  draftSplitFor,
  nextUneditedKey,
  withoutBatchMismatch,
  type DraftSplit,
} from '@/lib/voiceSplitPure';

// Every message is its own key, so a test can tell which check spoke.
const STRINGS = new Proxy({}, { get: (_, key) => String(key) }) as never;

const people = ['you', 'joseph', 'vivin', 'salath'];
const base = {
  weights: {},
  percents: {},
  exacts: {},
  participants: people,
  currency: 'INR',
  amount: 50000n,
};

function sheet(splitKind: SplitKind, over: Partial<typeof base> = {}) {
  const state = { ...base, ...over, splitKind };
  const params = splitParamsFor(state);
  return {
    shares: previewShares({
      amount: state.amount,
      currency: 'INR',
      params,
      participants: state.participants,
      seed: 'food',
    }),
    issue: splitIssueFor(state, STRINGS, 'en-IN'),
  };
}
const total = (shares: Map<string, bigint> | null): bigint =>
  [...(shares ?? new Map<string, bigint>()).values()].reduce((a, b) => a + b, 0n);

describe('shares of one draft', () => {
  it('equally: each share is the total over the people', () => {
    const { shares, issue } = sheet(SplitKind.Equal);
    expect([...(shares ?? [])].map(([, v]) => v)).toEqual([12500n, 12500n, 12500n, 12500n]);
    expect(issue).toBeNull();
  });
  it('equally: an odd minor unit lands on somebody and the total holds', () => {
    expect(total(sheet(SplitKind.Equal, { amount: 50001n }).shares)).toBe(50001n);
  });
  it('by amount: must total exactly, and says what is left', () => {
    const exacts = { you: '200', joseph: '100', vivin: '100', salath: '50' };
    expect(sheet(SplitKind.Exact, { exacts }).issue).toBe('paidLeftToAssign');
    expect(sheet(SplitKind.Exact, { exacts: { ...exacts, salath: '300' } }).issue).toBe(
      'paidOverAssigned',
    );
    const ok = sheet(SplitKind.Exact, { exacts: { ...exacts, salath: '100' } });
    expect(ok.issue).toBeNull();
    expect(ok.shares?.get('you')).toBe(20000n);
  });
  it('by percentage: must reach 100', () => {
    const percents = { you: '40', joseph: '30', vivin: '20', salath: '5' };
    expect(sheet(SplitKind.Percent, { percents }).issue).not.toBeNull();
    const ok = sheet(SplitKind.Percent, { percents: { ...percents, salath: '10' } });
    expect(ok.issue).toBeNull();
    expect(ok.shares?.get('you')).toBe(20000n);
    expect(ok.shares?.get('salath')).toBe(5000n);
  });
});

describe('a split saved on one draft', () => {
  const split: DraftSplit = {
    amount: 50000n,
    payerId: 'you',
    payers: { you: 50000n },
    params: { kind: 'equal' } as SplitParams,
    participants: people,
    groupId: 'g1',
  };
  it('applies to its own draft and group', () => {
    expect(draftSplitFor({ a: split }, 'a', 50000n, 'g1')).toBe(split);
    expect(draftSplitFor({ a: split }, 'b', 50000n, 'g1')).toBeNull();
    expect(draftSplitFor({ a: split }, 'a', null, 'g1')).toBeNull();
    expect(draftSplitFor({ a: split }, 'a', 50000n, 'g2')).toBeNull();
  });
});

describe('Next sequencing', () => {
  const keys = ['food', 'petrol', 'tea'];
  it('moves to the next expense not yet split, wrapping round', () => {
    expect(nextUneditedKey(keys, new Set(['food']), 'food')).toBe('petrol');
    expect(nextUneditedKey(keys, new Set(['food', 'petrol']), 'petrol')).toBe('tea');
    expect(nextUneditedKey(keys, new Set(['petrol', 'tea']), 'tea')).toBe('food');
  });
  it('is null when none remain, and for a single expense', () => {
    expect(nextUneditedKey(keys, new Set(keys), 'food')).toBeNull();
    expect(nextUneditedKey(['only'], new Set(), 'only')).toBeNull();
  });
});

describe('the batch sum-mismatch flag', () => {
  const mk = (amount: bigint): DraftSplit => ({
    amount,
    payerId: 'you',
    payers: { you: amount },
    params: { kind: 'equal' } as SplitParams,
    participants: people,
    groupId: 'g1',
  });
  const problems = [{ code: 'exact_sum_mismatch' }, { code: 'payer_unresolved' }];
  const drafts = [
    { key: 'food', amount: 50000n },
    { key: 'petrol', amount: 80000n },
  ];
  it('holds Save until every expense has its own split', () => {
    expect(withoutBatchMismatch(problems, drafts, {}, 'g1')).toHaveLength(2);
    expect(withoutBatchMismatch(problems, drafts, { food: mk(50000n) }, 'g1')).toHaveLength(2);
  });
  it('lifts only the mismatch once each expense is fixed, so Save enables', () => {
    const fixed = { food: mk(50000n), petrol: mk(80000n) };
    expect(withoutBatchMismatch(problems, drafts, fixed, 'g1')).toEqual([
      { code: 'payer_unresolved' },
    ]);
    expect(withoutBatchMismatch([{ code: 'exact_sum_mismatch' }], drafts, fixed, 'g1')).toEqual([]);
  });
  it('does not lift it when a by-amount split no longer fits, or the group changed', () => {
    const exact = { ...mk(80000n), params: { kind: 'exact', amounts: {} } as SplitParams };
    const fixed = { food: mk(50000n), petrol: exact };
    const edited = [drafts[0]!, { key: 'petrol', amount: 90000n }];
    expect(withoutBatchMismatch(problems, edited, fixed, 'g1')).toHaveLength(2);
    expect(withoutBatchMismatch(problems, drafts, fixed, 'g2')).toHaveLength(2);
  });
});
