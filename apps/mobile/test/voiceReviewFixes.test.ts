/**
 * Review fixes on the voice split work: an amount edit keeps who shares, the batch rows say what
 * will be saved, a lone expense shows what Save writes, leavers come off each expense's own split,
 * a new group's people go into that group, blocked people are never offered, and Done on the
 * "Paid by" view applies.
 */

import { describe, expect, it } from 'vitest';

import { computeShares, type SplitParams } from '@waves/core';

import { withoutBlocked } from '@/lib/voiceAgentListPure';
import {
  batchPlanShape,
  draftSplitFor,
  ghostGroupId,
  overrideAfterLeavers,
  payerDoneAction,
  planFromOwn,
  type DraftSplit,
} from '@/lib/voiceSplitPure';

const people = ['you', 'joseph', 'vivin'];
const own = (over: Partial<DraftSplit> = {}): DraftSplit => ({
  amount: 50000n,
  payerId: 'you',
  payers: { you: 50000n },
  params: { kind: 'equal' } as SplitParams,
  participants: people,
  groupId: 'g1',
  ...over,
});

describe('an amount edit keeps who shares (fix 4)', () => {
  it('equal: kept, payers scaled to the new total', () => {
    const kept = draftSplitFor({ a: own() }, 'a', 60000n, 'g1');
    expect(kept?.participants).toEqual(people);
    expect(kept?.amount).toBe(60000n);
    expect(kept?.payers).toEqual({ you: 60000n });
  });
  it('percent is kept; several payers keep their proportions', () => {
    const percent = own({
      params: { kind: 'percent', basisPoints: { you: 5000, joseph: 3000, vivin: 2000 } } as never,
      payers: { you: 30000n, joseph: 20000n },
    });
    const kept = draftSplitFor({ a: percent }, 'a', 100000n, 'g1');
    expect(kept?.params.kind).toBe('percent');
    expect(kept?.payers).toEqual({ you: 60000n, joseph: 40000n });
  });
  it('by amount is dropped: typed amounts no longer fit', () => {
    const exact = own({ params: { kind: 'exact', amounts: { you: 50000n } } as never });
    expect(draftSplitFor({ a: exact }, 'a', 60000n, 'g1')).toBeNull();
  });
});

describe('the batch rows (fix 3)', () => {
  it('no split set: the batch plan; all the same: that split; mixed or partial: custom', () => {
    expect(batchPlanShape([null, null]).none).toBe(true);
    const same = batchPlanShape([own(), own({ amount: 80000n })]);
    expect(same).toMatchObject({ none: false, sameSplit: true, samePayer: true });
    const differs = batchPlanShape([own(), own({ participants: ['you', 'joseph'] })]);
    expect(differs.sameSplit).toBe(false);
    expect(differs.samePayer).toBe(true);
    const partial = batchPlanShape([own(), null]);
    expect(partial).toMatchObject({ none: false, sameSplit: false, samePayer: false });
  });
});

describe('a lone expense shows what Save writes (fix 5)', () => {
  it('the plan is the expense’s own split', () => {
    const plan = planFromOwn(own({ payerId: 'joseph', payers: { joseph: 50000n } }));
    expect(plan).toMatchObject({ payerId: 'joseph', participantIds: people });
    expect(plan.payers).toEqual({ joseph: 50000n });
  });
});

describe('people who have left come off each expense’s own split (fix 6)', () => {
  it('equal: split again without them', () => {
    const outcome = overrideAfterLeavers(own(), 'INR', 'k', new Set(['joseph']));
    expect(outcome).toMatchObject({ status: 'resplit', participants: ['you', 'vivin'] });
  });
  it('by amount for a leaver who owes something: re-check', () => {
    const exact = own({
      params: { kind: 'exact', amounts: { you: 20000n, joseph: 20000n, vivin: 10000n } } as never,
    });
    expect(overrideAfterLeavers(exact, 'INR', 'k', new Set(['joseph'])).status).toBe('recheck');
  });
  it('nobody left: nothing changes', () => {
    expect(overrideAfterLeavers(own(), 'INR', 'k', new Set(['someone-else']))).toEqual({
      status: 'ok',
    });
  });
});

describe('a new group with people (fix 1)', () => {
  it('the people are added to the new group, and an expense splits among them', () => {
    expect(ghostGroupId({ kind: 'create', groupId: 'new-g' })).toBe('new-g');
    expect(ghostGroupId({ kind: 'people', groupId: 'p-g' })).toBe('p-g');
    expect(ghostGroupId({ kind: 'existing', groupId: 'x' })).toBe('');
    const shares = computeShares({
      amount: 60000n,
      currency: 'INR',
      params: { kind: 'equal' } as SplitParams,
      participants: ['me', 'ghost-joseph', 'ghost-vivian'],
      seed: 'k',
    });
    expect([...shares.values()]).toEqual([20000n, 20000n, 20000n]);
  });
});

describe('blocked people are never offered (fix 7)', () => {
  it('drops a blocked account, keeps placeholders and others', () => {
    const rows = [
      { id: 'a', profile_id: 'p-blocked' },
      { id: 'b', profile_id: 'p-ok' },
      { id: 'c', profile_id: null },
    ];
    expect(withoutBlocked(rows, new Set(['p-blocked'])).map((row) => row.id)).toEqual(['b', 'c']);
  });
});

describe('Done on the Paid by view (fix 9)', () => {
  it('applies when the split is valid, else goes back to the people', () => {
    expect(payerDoneAction(true)).toBe('apply');
    expect(payerDoneAction(false)).toBe('back');
  });
});
