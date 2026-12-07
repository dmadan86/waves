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

describe('dropRemovedParticipants with the shares as sent', () => {
  const zero = new Map([
    ['a', 500n],
    ['b', 500n],
    ['joseph', 0n],
  ]);
  const paid = new Map([
    ['a', 400n],
    ['b', 400n],
    ['joseph', 200n],
  ]);
  const ids = ['a', 'b', 'joseph'];

  it('leaves a leaver at zero off an exact split', () => {
    const out = dropRemovedParticipants(
      { kind: 'exact', amounts: { a: 500n, b: 500n, joseph: 0n } },
      ids,
      GONE,
      zero,
    );
    expect(out).toMatchObject({
      status: 'resplit',
      params: { kind: 'exact', amounts: { a: 500n, b: 500n } },
      participants: ['a', 'b'],
    });
  });

  it('leaves a leaver at zero off percent and adjustment splits', () => {
    expect(
      dropRemovedParticipants(
        { kind: 'percent', basisPoints: { a: 5000, b: 5000, joseph: 0 } },
        ids,
        GONE,
        zero,
      ).status,
    ).toBe('resplit');
    expect(
      dropRemovedParticipants({ kind: 'adjustment', adjustments: { joseph: 0n } }, ids, GONE, zero)
        .status,
    ).toBe('resplit');
  });

  it('refuses when a leaver carries money', () => {
    expect(
      dropRemovedParticipants(
        { kind: 'exact', amounts: { a: 400n, b: 400n, joseph: 200n } },
        ids,
        GONE,
        paid,
      ),
    ).toEqual({ status: 'recheck', dropped: ['joseph'] });
  });
});

describe('dropRemovedParticipants edge cases from review', () => {
  it('keeps a percent split valid when the leaver rounds to nothing', () => {
    const seed = '00000005-0000-4000-8000-000000000000';
    const params = { kind: 'percent', basisPoints: { a: 9999, c: 1 } } as const;
    const asSent = computeShares({
      amount: 100n,
      currency: 'INR',
      params,
      participants: ['a', 'c'],
      seed,
    });
    expect(asSent.get('c')).toBe(0n);
    const out = dropRemovedParticipants(params, ['a', 'c'], new Set(['c']), asSent);
    if (out.status !== 'resplit') throw new Error('expected resplit');
    const after = computeShares({
      amount: 100n,
      currency: 'INR',
      params: out.params,
      participants: out.participants,
      seed,
    });
    expect(after.get('a')).toBe(asSent.get('a'));
  });

  it('asks for a re-check when only the leaver had any weight', () => {
    expect(
      dropRemovedParticipants(
        { kind: 'shares', weights: { a: 0, joseph: 2 } },
        ['a', 'joseph'],
        GONE,
      ),
    ).toEqual({ status: 'recheck', dropped: ['joseph'] });
  });
});
