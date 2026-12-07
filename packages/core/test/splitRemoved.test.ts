import { describe, expect, it } from 'vitest';

import { computeShares, dropRemovedParticipants } from '../src/split';

const GONE = new Set(['joseph']);
const four = ['a', 'b', 'c', 'joseph'];

describe('dropRemovedParticipants', () => {
  it('leaves a split alone when nobody has left', () => {
    expect(dropRemovedParticipants({ kind: 'equal' }, four, new Set()).status).toBe('unchanged');
  });

  it('re-splits an equal bill among the remaining three', () => {
    const out = dropRemovedParticipants({ kind: 'equal' }, four, GONE);
    expect(out).toMatchObject({ status: 'resplit', participants: ['a', 'b', 'c'] });
    if (out.status !== 'resplit') throw new Error('expected resplit');
    const shares = computeShares({
      amount: 899900n,
      currency: 'INR',
      params: out.params,
      participants: out.participants,
      seed: 'e',
    });
    expect([...shares.values()].reduce((s, v) => s + v, 0n)).toBe(899900n);
    expect(shares.has('joseph')).toBe(false);
  });

  it('forgets a removed weight in a shares split', () => {
    const out = dropRemovedParticipants(
      { kind: 'shares', weights: { a: 1, b: 2, c: 1, joseph: 3 } },
      four,
      GONE,
    );
    expect(out).toMatchObject({
      status: 'resplit',
      params: { kind: 'shares', weights: { a: 1, b: 2, c: 1 } },
    });
  });

  it.each([
    { kind: 'exact', amounts: { a: 1n, joseph: 2n } },
    { kind: 'percent', basisPoints: { a: 5000, joseph: 5000 } },
    { kind: 'adjustment', adjustments: { joseph: 5n } },
  ] as const)('asks for a re-check on a $kind split', (params) => {
    expect(dropRemovedParticipants(params, four, GONE)).toEqual({
      status: 'recheck',
      dropped: ['joseph'],
    });
  });

  it('asks for a re-check when nobody is left', () => {
    expect(dropRemovedParticipants({ kind: 'equal' }, ['joseph'], GONE).status).toBe('recheck');
  });
});
