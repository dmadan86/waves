import { describe, expect, it } from 'vitest';

import {
  computeShares,
  parseSplitParams,
  resplitShares,
  serialiseSplitParams,
  storedShares,
  type ShareMap,
  type SplitParams,
} from '../src/index';

const MODES = ['share_equally', 'proportional', 'equal'] as const;
const sum = (shares: ShareMap) => [...shares.values()].reduce((a, b) => a + b, 0n);

/** Every split kind over four people, `gone` and `left` being the ones who are out of the group. */
function kinds(amount: bigint): SplitParams[] {
  const third = amount / 3n;
  return [
    { kind: 'equal' },
    { kind: 'exact', amounts: { a: third, b: 0n, gone: third, left: amount - 2n * third } },
    { kind: 'percent', basisPoints: { a: 1, b: 4999, gone: 3000, left: 2000 } },
    { kind: 'shares', weights: { a: 0.5, b: 1, gone: 2, left: 100 } },
    { kind: 'adjustment', adjustments: { gone: amount / 5n } },
    {
      kind: 'itemized',
      items: [{ total: amount - amount / 10n }],
      claims: { 0: ['a', 'b', 'gone', 'left'] },
      tip: amount / 10n,
    },
    { kind: 'units', units: { fam: ['a', 'gone'], b: ['b'], left: ['left'] } },
  ];
}

describe('resplitShares', () => {
  it('sums to the bill and recomputes to the same shares, for every kind and mode', () => {
    let checked = 0;
    for (const amount of [1n, 2n, 3n, 7n, 101n, 99999n, 9007199254740993n]) {
      for (const params of kinds(amount)) {
        for (let n = 0; n < 12; n += 1) {
          const bill = { amount, currency: 'INR', params, seed: `bill-${n}` };
          const shares = computeShares({ ...bill, participants: ['a', 'b', 'gone', 'left'] });
          const remaining = ['a', 'b'].filter((id) => shares.get(id)! > 0n);
          if (remaining.length === 0) continue;
          for (const mode of MODES) {
            const next = resplitShares({ ...bill, shares, remaining }, mode);
            expect(sum(next.shares)).toBe(amount);
            expect([...next.shares.keys()].sort()).toEqual([...remaining].sort());
            // What a later read or edit does with the saved bill: the params back off the wire,
            // over the members the bill lists.
            const again = computeShares({
              ...bill,
              params: parseSplitParams(
                JSON.parse(JSON.stringify(serialiseSplitParams(next.params))),
              ),
              participants: [...next.shares.keys()],
            });
            expect(again).toEqual(next.shares);
            checked += 1;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it('hands leftovers out by the remainder rule, seeded by the expense id', () => {
    const shares = new Map([
      ['a', 10n],
      ['b', 10n],
      ['gone', 81n],
    ]);
    const extraTo = (seed: string) =>
      resplitShares(
        {
          amount: 101n,
          currency: 'INR',
          params: { kind: 'exact', amounts: Object.fromEntries(shares) },
          seed,
          shares,
          remaining: ['a', 'b'],
        },
        'proportional',
      ).shares.get('a');
    expect(new Set(['e1', 'e2', 'e3', 'e4', 'e5'].map(extraTo))).toEqual(new Set([50n, 51n]));
  });

  it('keeps exact amounts above 2^53 exact', () => {
    const big = 9007199254740993n;
    const shares = new Map([
      ['a', big],
      ['b', big + 2n],
      ['gone', 2n * big + 2n],
    ]);
    const next = resplitShares(
      {
        amount: 4n * big + 4n,
        currency: 'INR',
        params: { kind: 'exact', amounts: Object.fromEntries(shares) },
        seed: 'e1',
        shares,
        remaining: ['a', 'b'],
      },
      'proportional',
    );
    expect(Object.fromEntries(next.shares)).toEqual({ a: 2n * big, b: 2n * big + 4n });
  });

  it('works from the stored shares when the params name a member who was merged away', () => {
    const next = resplitShares(
      {
        amount: 10000n,
        currency: 'INR',
        params: { kind: 'percent', basisPoints: { placeholder: 5000, b: 3000, gone: 2000 } },
        seed: 'e1',
        shares: new Map([
          ['a', 5000n],
          ['b', 3000n],
          ['gone', 2000n],
        ]),
        remaining: ['a', 'b'],
      },
      'proportional',
    );
    expect(next.params.kind).toBe('exact');
    expect(Object.fromEntries(next.shares)).toEqual({ a: 6250n, b: 3750n });
  });

  it('reads stored shares, and refuses a malformed amount', () => {
    expect(storedShares([{ member_id: 'a', amount: '5' }])).toEqual(new Map([['a', 5n]]));
    expect(storedShares([{ member_id: 'a', amount: '12.5' }])).toBeNull();
  });
});
