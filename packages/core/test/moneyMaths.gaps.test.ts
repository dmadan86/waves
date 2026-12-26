/**
 * Coverage-gap tests for the money maths: remainder rotation, zero/negative
 * amounts, multi-currency balances, simplify with cycles, 0/3-decimal
 * currencies and BigInt boundaries.
 */

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { computeNetBalances } from '../src/balances/balances.js';
import { SettlementStatus, type ExpenseSnapshot } from '../src/balances/types.js';
import { convert, invertRate, type FxRate } from '../src/money/fx.js';
import {
  divideRoundHalfAwayFromZero,
  money,
  parseMajor,
  toMajorString,
} from '../src/money/money.js';
import { simplify, simplifyPairwise } from '../src/simplify/simplify.js';
import { computeShares } from '../src/split/computeShares.js';
import {
  distributeProportionally,
  distributeRemainder,
  fnv1a32,
  rotationOffset,
  stableOrder,
} from '../src/split/remainder.js';
import { SplitError } from '../src/split/types.js';

const sum = (m: Map<string, bigint>): bigint => [...m.values()].reduce((a, b) => a + b, 0n);

describe('remainder rotation', () => {
  it('rotationOffset is 0 for an empty or negative count', () => {
    expect(rotationOffset('x', 0)).toBe(0);
    expect(rotationOffset('x', -3)).toBe(0);
  });

  it('fnv1a32 matches the published test vectors', () => {
    expect(fnv1a32('')).toBe(0x811c9dc5);
    expect(fnv1a32('a')).toBe(0xe40c292c);
    expect(fnv1a32('foobar')).toBe(0xbf9cf968);
  });

  it('distributeRemainder wraps around the end of the order', () => {
    const shares = new Map([
      ['a', 0n],
      ['b', 0n],
      ['c', 0n],
    ]);
    distributeRemainder(shares, 2n, ['a', 'b', 'c'], 2);
    expect([...shares]).toEqual([
      ['a', 1n],
      ['b', 0n],
      ['c', 1n],
    ]);
  });

  it('distributeRemainder handles negative and multi-round remainders', () => {
    const shares = new Map([
      ['a', 0n],
      ['b', 0n],
      ['c', 0n],
    ]);
    distributeRemainder(shares, -7n, ['a', 'b', 'c'], 1);
    expect(shares.get('a')).toBe(-2n);
    expect(shares.get('b')).toBe(-3n);
    expect(shares.get('c')).toBe(-2n);
    expect(sum(shares)).toBe(-7n);
  });

  it('distributeRemainder is a no-op for zero remainder or empty order', () => {
    const shares = new Map([['a', 5n]]);
    distributeRemainder(shares, 0n, ['a'], 0);
    distributeRemainder(shares, 3n, [], 0);
    expect(shares.get('a')).toBe(5n);
  });

  it('distributeProportionally gives zeros when every weight is zero', () => {
    const out = distributeProportionally(
      100n,
      new Map([
        ['b', 0n],
        ['a', 0n],
      ]),
      's',
    );
    expect([...out]).toEqual([
      ['a', 0n],
      ['b', 0n],
    ]);
  });

  it('distributeProportionally never hands leftovers to zero-weight members', () => {
    const out = distributeProportionally(
      100n,
      new Map([
        ['a', 1n],
        ['b', 0n],
        ['c', 2n],
      ]),
      'a',
    );
    expect(out.get('b')).toBe(0n);
    expect(sum(out)).toBe(100n);
  });

  it('odd equal splits: shares differ by at most 1 minor unit and sum exactly', () => {
    for (const amount of [1n, 2n, 97n, 100n, 1_000_001n]) {
      for (const n of [2, 3, 7, 11]) {
        const participants = Array.from({ length: n }, (_, i) => `m${i}`);
        const shares = computeShares({
          amount,
          currency: 'INR',
          params: { kind: 'equal' },
          participants,
          seed: `e-${amount}-${n}`,
        });
        const values = [...shares.values()];
        const max = values.reduce((a, b) => (a > b ? a : b));
        const min = values.reduce((a, b) => (a < b ? a : b));
        expect(sum(shares)).toBe(amount);
        expect(max - min).toBeLessThanOrEqual(1n);
      }
    }
  });

  it('1 paisa across 3 people lands on exactly one person, varying by seed', () => {
    const owners = new Set<string>();
    for (let i = 0; i < 40; i += 1) {
      const shares = computeShares({
        amount: 1n,
        currency: 'INR',
        params: { kind: 'equal' },
        participants: ['a', 'b', 'c'],
        seed: `expense-${i}`,
      });
      const holders = [...shares].filter(([, v]) => v === 1n);
      expect(holders).toHaveLength(1);
      owners.add(holders[0]![0]);
    }
    expect(owners.size).toBe(3);
  });

  it('percent split 33.33/33.33/33.34 on an odd total keeps the total', () => {
    const shares = computeShares({
      amount: 1001n,
      currency: 'INR',
      params: { kind: 'percent', basisPoints: { a: 3333, b: 3333, c: 3334 } },
      participants: ['a', 'b', 'c'],
      seed: 'p',
    });
    expect(sum(shares)).toBe(1001n);
  });

  it('property: stableOrder is a sorted permutation', () => {
    fc.assert(
      fc.property(fc.uniqueArray(fc.string({ maxLength: 6 })), (ids) => {
        const out = stableOrder(ids);
        expect(out).toHaveLength(ids.length);
        expect(out).toEqual([...ids].sort());
      }),
    );
  });
});

describe('zero and negative amounts', () => {
  it('a zero expense gives everyone a zero share', () => {
    const shares = computeShares({
      amount: 0n,
      currency: 'INR',
      params: { kind: 'equal' },
      participants: ['a', 'b'],
      seed: 'z',
    });
    expect([...shares.values()]).toEqual([0n, 0n]);
  });

  it('a negative total is rejected', () => {
    expect(() =>
      computeShares({
        amount: -1n,
        currency: 'INR',
        params: { kind: 'equal' },
        participants: ['a'],
        seed: 'n',
      }),
    ).toThrow(SplitError);
  });

  it('divideRoundHalfAwayFromZero rounds halves away on both signs', () => {
    expect(divideRoundHalfAwayFromZero(5n, 2n)).toBe(3n);
    expect(divideRoundHalfAwayFromZero(-5n, 2n)).toBe(-3n);
    expect(divideRoundHalfAwayFromZero(5n, -2n)).toBe(-3n);
    expect(divideRoundHalfAwayFromZero(-5n, -2n)).toBe(3n);
    expect(divideRoundHalfAwayFromZero(-4n, 3n)).toBe(-1n);
    expect(divideRoundHalfAwayFromZero(0n, -7n)).toBe(0n);
    expect(() => divideRoundHalfAwayFromZero(1n, 0n)).toThrow();
  });

  it('a refund (negative payer) nets and simplifies correctly', () => {
    const refund: ExpenseSnapshot = {
      id: 'r',
      currency: 'INR',
      amount: 0n,
      payers: { ravi: 40n, asha: -40n },
      shares: { ravi: 0n, asha: 0n },
      date: '2026-01-01',
    };
    const balances = computeNetBalances([refund], []);
    expect(balances.get('INR')?.get('ravi')).toBe(40n);
    expect(balances.get('INR')?.get('asha')).toBe(-40n);
    expect(simplify(balances)).toEqual([
      { from: 'asha', to: 'ravi', currency: 'INR', amount: 40n },
    ]);
  });

  it('parseMajor / toMajorString handle sign and zero', () => {
    expect(parseMajor('-0.05', 'INR').minor).toBe(-5n);
    expect(toMajorString(money(-5n, 'INR'))).toBe('-0.05');
    expect(toMajorString(money(0n, 'INR'))).toBe('0.00');
  });
});

describe('0-decimal and 3-decimal currencies', () => {
  it('JPY has no fractional part', () => {
    expect(parseMajor('1500', 'JPY').minor).toBe(1500n);
    expect(toMajorString(money(1500n, 'JPY'))).toBe('1500');
    expect(toMajorString(money(-7n, 'JPY'))).toBe('-7');
    expect(() => parseMajor('1500.5', 'JPY')).toThrow();
  });

  it.each(['KWD', 'BHD'] as const)('%s keeps three decimals', (code) => {
    expect(parseMajor('1.005', code).minor).toBe(1005n);
    expect(parseMajor('2', code).minor).toBe(2000n);
    expect(toMajorString(money(1005n, code))).toBe('1.005');
    expect(toMajorString(money(5n, code))).toBe('0.005');
    expect(toMajorString(money(-1500n, code))).toBe('-1.500');
    expect(() => parseMajor('1.0051', code)).toThrow();
  });

  it('a 3-decimal equal split of 1.000 across 3 loses no fils', () => {
    const shares = computeShares({
      amount: 1000n,
      currency: 'KWD',
      params: { kind: 'equal' },
      participants: ['a', 'b', 'c'],
      seed: 'k',
    });
    expect([...shares.values()].sort()).toEqual([333n, 333n, 334n]);
  });

  const rate = (from: string, to: string, num: bigint, den: bigint): FxRate => ({
    from,
    to,
    num,
    den,
    ts: '2026-01-01T00:00:00Z',
    source: 'manual',
  });

  it('converts between exponents 0, 2 and 3 in minor units', () => {
    expect(convert(money(1000n, 'KWD'), rate('KWD', 'INR', 300n, 1n)).minor).toBe(30000n);
    expect(convert(money(100n, 'USD'), rate('USD', 'JPY', 150n, 1n)).minor).toBe(150n);
    expect(convert(money(1000n, 'JPY'), rate('JPY', 'KWD', 21n, 10000n)).minor).toBe(2100n);
    expect(convert(money(1000n, 'BHD'), rate('BHD', 'USD', 265n, 100n)).minor).toBe(265n);
  });

  it('rounds a half-fils conversion away from zero, symmetric for refunds', () => {
    const r = rate('USD', 'KWD', 1n, 20n);
    expect(convert(money(1n, 'USD'), r).minor).toBe(1n);
    expect(convert(money(-1n, 'USD'), r).minor).toBe(-1n);
    expect(convert(money(0n, 'USD'), r).minor).toBe(0n);
  });

  it('invertRate swaps the pair and the fraction', () => {
    const inv = invertRate(rate('USD', 'JPY', 150n, 1n));
    expect([inv.from, inv.to, inv.num, inv.den]).toEqual(['JPY', 'USD', 1n, 150n]);
  });
});

describe('multi-currency balances', () => {
  const exp = (
    id: string,
    currency: string,
    payers: Record<string, bigint>,
    shares: Record<string, bigint>,
  ): ExpenseSnapshot => ({
    id,
    currency,
    amount: Object.values(shares).reduce((a, b) => a + b, 0n),
    payers,
    shares,
    date: '2026-01-01',
  });

  it('keeps currencies separate and each sums to zero', () => {
    const balances = computeNetBalances(
      [
        exp('1', 'INR', { a: 10000n }, { a: 5000n, b: 5000n }),
        exp('2', 'KWD', { b: 3001n }, { a: 1500n, b: 1501n }),
        exp('3', 'JPY', { c: 900n }, { a: 300n, b: 300n, c: 300n }),
      ],
      [
        {
          id: 's',
          from: 'b',
          to: 'a',
          currency: 'INR',
          amount: 5000n,
          status: SettlementStatus.Confirmed,
          at: '2026-01-02T00:00:00Z',
        },
      ],
    );
    expect([...balances.keys()].sort()).toEqual(['INR', 'JPY', 'KWD']);
    for (const perCurrency of balances.values()) expect(sum(perCurrency)).toBe(0n);
    expect(balances.get('INR')?.get('a')).toBe(0n);
    expect(balances.get('KWD')?.get('b')).toBe(1500n);
  });

  it('ignores cancelled and disputed settlements and soft-deleted expenses', () => {
    const deleted = { ...exp('d', 'INR', { a: 100n }, { b: 100n }), deletedAt: '2026-01-03' };
    const mk = (status: SettlementStatus) => ({
      id: status,
      from: 'b',
      to: 'a',
      currency: 'INR',
      amount: 100n,
      status,
      at: '2026-01-02T00:00:00Z',
    });
    const balances = computeNetBalances(
      [deleted],
      [mk(SettlementStatus.Cancelled), mk(SettlementStatus.Disputed)],
    );
    expect(balances.get('INR')?.get('a') ?? 0n).toBe(0n);
  });
});

describe('simplify with 3+ people and cycles', () => {
  it('a pure 3-cycle of equal debts collapses to nothing', () => {
    expect(
      simplifyPairwise([
        { from: 'a', to: 'b', currency: 'INR', amount: 100n },
        { from: 'b', to: 'c', currency: 'INR', amount: 100n },
        { from: 'c', to: 'a', currency: 'INR', amount: 100n },
      ]),
    ).toEqual([]);
  });

  it('an uneven 4-cycle nets to at most 3 transfers with positions preserved', () => {
    const transfers = simplifyPairwise([
      { from: 'a', to: 'b', currency: 'INR', amount: 100n },
      { from: 'b', to: 'c', currency: 'INR', amount: 70n },
      { from: 'c', to: 'd', currency: 'INR', amount: 50n },
      { from: 'd', to: 'a', currency: 'INR', amount: 20n },
    ]);
    expect(transfers.length).toBeLessThanOrEqual(3);
    const net = new Map<string, bigint>();
    for (const t of transfers) {
      net.set(t.from, (net.get(t.from) ?? 0n) - t.amount);
      net.set(t.to, (net.get(t.to) ?? 0n) + t.amount);
    }
    expect(net.get('a')).toBe(-80n);
    expect(net.get('b')).toBe(30n);
    expect(net.get('c')).toBe(20n);
    expect(net.get('d')).toBe(30n);
  });

  it('equal-amount ties break by member id, identically for any input order', () => {
    const edges = [
      { from: 'z', to: 'a', currency: 'INR', amount: 50n },
      { from: 'y', to: 'b', currency: 'INR', amount: 50n },
    ];
    const first = simplifyPairwise(edges);
    expect(simplifyPairwise([...edges].reverse())).toEqual(first);
    expect(first[0]).toMatchObject({ from: 'y', to: 'a' });
  });

  it('simplifies each currency independently, ordered by code', () => {
    const t = simplifyPairwise([
      { from: 'a', to: 'b', currency: 'KWD', amount: 1n },
      { from: 'b', to: 'a', currency: 'INR', amount: 2n },
    ]);
    expect(t.map((x) => x.currency)).toEqual(['INR', 'KWD']);
  });

  it('ignores zero balances and empty input', () => {
    const zeros = new Map([
      [
        'INR',
        new Map([
          ['a', 0n],
          ['b', 0n],
        ]),
      ],
    ]);
    expect(simplify(zeros)).toEqual([]);
    expect(simplify(new Map())).toEqual([]);
  });

  it('property: net positions preserved and ≤ n-1 transfers per currency', () => {
    const edge = fc.record({
      from: fc.constantFrom('a', 'b', 'c', 'd', 'e'),
      to: fc.constantFrom('a', 'b', 'c', 'd', 'e'),
      currency: fc.constantFrom('INR', 'KWD', 'JPY'),
      amount: fc.bigInt({ min: 1n, max: 10n ** 12n }),
    });
    fc.assert(
      fc.property(fc.array(edge, { maxLength: 30 }), (raw) => {
        const edges = raw.filter((e) => e.from !== e.to);
        const transfers = simplifyPairwise(edges);
        const want = new Map<string, bigint>();
        const got = new Map<string, bigint>();
        const bump = (m: Map<string, bigint>, c: string, who: string, d: bigint): void => {
          m.set(`${c}|${who}`, (m.get(`${c}|${who}`) ?? 0n) + d);
        };
        for (const e of edges) {
          bump(want, e.currency, e.from, -e.amount);
          bump(want, e.currency, e.to, e.amount);
        }
        for (const t of transfers) {
          bump(got, t.currency, t.from, -t.amount);
          bump(got, t.currency, t.to, t.amount);
          expect(t.amount > 0n).toBe(true);
        }
        for (const [k, v] of want) expect(got.get(k) ?? 0n).toBe(v);
        for (const [k, v] of got) expect(want.get(k) ?? 0n).toBe(v);
        for (const c of ['INR', 'KWD', 'JPY']) {
          expect(transfers.filter((t) => t.currency === c).length).toBeLessThanOrEqual(4);
        }
      }),
    );
  });
});

describe('BigInt boundaries', () => {
  const HUGE = 2n ** 63n;

  it('money() rejects unsafe numbers but accepts any bigint', () => {
    expect(() => money(Number.MAX_SAFE_INTEGER + 1, 'INR')).toThrow();
    expect(() => money(1.5, 'INR')).toThrow();
    expect(money(HUGE, 'INR').minor).toBe(HUGE);
    expect(money(-HUGE, 'INR').minor).toBe(-HUGE);
  });

  it('equal split past 2^63 stays exact', () => {
    const amount = HUGE * 3n + 2n;
    const shares = computeShares({
      amount,
      currency: 'INR',
      params: { kind: 'equal' },
      participants: ['a', 'b', 'c'],
      seed: 'h',
    });
    expect(sum(shares)).toBe(amount);
    for (const v of shares.values()) expect(v === HUGE || v === HUGE + 1n).toBe(true);
  });

  it('proportional split past 2^63 stays exact', () => {
    const total = HUGE * 7n + 5n;
    const out = distributeProportionally(
      total,
      new Map([
        ['a', 1n],
        ['b', 2n],
        ['c', 4n],
      ]),
      's',
    );
    expect(sum(out)).toBe(total);
  });

  it('FX conversion on huge amounts has no float drift', () => {
    const r: FxRate = { from: 'USD', to: 'INR', num: 8312345n, den: 100000n, ts: 't', source: 'm' };
    const big = 10n ** 20n;
    expect(convert(money(big, 'USD'), r).minor).toBe((big * 8312345n) / 100000n);
  });

  it('property: percent splits of huge totals always sum exactly', () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: 0n, max: 2n ** 80n }),
        fc.integer({ min: 0, max: 10000 }),
        fc.string({ minLength: 1, maxLength: 8 }),
        (amount, bp, seed) => {
          const shares = computeShares({
            amount,
            currency: 'INR',
            params: { kind: 'percent', basisPoints: { a: bp, b: 10000 - bp } },
            participants: ['a', 'b'],
            seed,
          });
          expect(sum(shares)).toBe(amount);
        },
      ),
    );
  });
});
