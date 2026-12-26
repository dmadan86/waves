/** Money-maths gap fillers: Money value type, per-currency minor units, split/balance/settlement invariants. */
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';

import {
  absolute,
  add,
  compare,
  divideRoundHalfAwayFromZero,
  equals,
  isNegative,
  isZero,
  KNOWN_MINOR_UNIT_EXPONENTS,
  minorUnitExponent,
  money,
  MoneyError,
  negate,
  parseMajor,
  subtract,
  sum,
  toMajorString,
  zero,
} from '../src/money/index.js';
import { computeShares, sumShares } from '../src/split/computeShares.js';
import { distributeProportionally } from '../src/split/remainder.js';
import { computeNetBalances, balanceSums } from '../src/balances/balances.js';
import { simplify } from '../src/simplify/simplify.js';
import { memberIds, seeds } from './arbitraries.js';

describe('Money value type', () => {
  it('rejects unsafe numbers and bad currencies, accepts bigint', () => {
    expect(() => money(1.5, 'INR')).toThrow(MoneyError);
    expect(() => money(Number.MAX_SAFE_INTEGER + 1, 'INR')).toThrow(MoneyError);
    expect(() => money(1, 'inr')).toThrow(MoneyError);
    expect(money(5, 'INR').minor).toBe(5n);
    expect(zero('JPY')).toEqual({ minor: 0n, currency: 'JPY' });
  });

  it('arithmetic, comparison and currency-mismatch guards', () => {
    const a = money(500n, 'INR');
    const b = money(200n, 'INR');
    expect(add(a, b).minor).toBe(700n);
    expect(subtract(b, a).minor).toBe(-300n);
    expect(negate(a).minor).toBe(-500n);
    expect(absolute(negate(a))).toEqual(a);
    expect(isZero(subtract(a, a))).toBe(true);
    expect(isNegative(negate(a))).toBe(true);
    expect(compare(a, b)).toBe(1);
    expect(compare(b, a)).toBe(-1);
    expect(compare(a, a)).toBe(0);
    expect(equals(a, money(500n, 'USD'))).toBe(false);
    expect(() => add(a, money(1n, 'USD'))).toThrow(MoneyError);
    expect(() => subtract(a, money(1n, 'USD'))).toThrow(MoneyError);
    expect(() => compare(a, money(1n, 'USD'))).toThrow(MoneyError);
    expect(sum([a, b], 'INR').minor).toBe(700n);
    expect(sum([], 'INR').minor).toBe(0n);
    expect(() => sum([a, money(1n, 'USD')], 'INR')).toThrow(MoneyError);
  });

  it('never yields negative zero', () => {
    expect(Object.is(Number(negate(zero('INR')).minor), 0)).toBe(true);
    expect(toMajorString(negate(zero('INR')))).toBe('0.00');
    expect(toMajorString(negate(zero('JPY')))).toBe('0');
  });

  it('divideRoundHalfAwayFromZero: halves away from zero, signs, zero divisor', () => {
    expect(divideRoundHalfAwayFromZero(5n, 2n)).toBe(3n);
    expect(divideRoundHalfAwayFromZero(-5n, 2n)).toBe(-3n);
    expect(divideRoundHalfAwayFromZero(5n, -2n)).toBe(-3n);
    expect(divideRoundHalfAwayFromZero(-5n, -2n)).toBe(3n);
    expect(divideRoundHalfAwayFromZero(4n, 3n)).toBe(1n);
    expect(divideRoundHalfAwayFromZero(-4n, 3n)).toBe(-1n);
    expect(divideRoundHalfAwayFromZero(0n, 7n)).toBe(0n);
    expect(() => divideRoundHalfAwayFromZero(1n, 0n)).toThrow(MoneyError);
  });
});

describe('minor units per currency', () => {
  const cases: [string, string, bigint][] = [
    ['JPY', '1500', 1500n],
    ['KRW', '0', 0n],
    ['KWD', '1.234', 1234n],
    ['BHD', '0.005', 5n],
    ['INR', '420.5', 42050n],
    ['USD', '-0.01', -1n],
    ['KWD', '12', 12000n],
  ];
  it.each(cases)('%s parseMajor(%s) = %s and round-trips', (cur, text, minor) => {
    expect(parseMajor(text, cur).minor).toBe(minor);
    expect(parseMajor(toMajorString(money(minor, cur)), cur).minor).toBe(minor);
  });

  it('rejects too many decimals and junk', () => {
    expect(() => parseMajor('1.5', 'JPY')).toThrow(MoneyError);
    expect(() => parseMajor('1.2345', 'KWD')).toThrow(MoneyError);
    expect(() => parseMajor('1.234', 'INR')).toThrow(MoneyError);
    expect(() => parseMajor('1,000', 'INR')).toThrow(MoneyError);
    expect(() => parseMajor('', 'INR')).toThrow(MoneyError);
    expect(() => parseMajor('abc', 'INR')).toThrow(MoneyError);
  });

  it('every known currency round-trips for huge and negative amounts', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...Object.keys(KNOWN_MINOR_UNIT_EXPONENTS)),
        fc.bigInt({ min: -(10n ** 24n), max: 10n ** 24n }),
        (cur, minor) => {
          const text = toMajorString(money(minor, cur));
          expect(parseMajor(text, cur).minor).toBe(minor);
          expect(text).not.toMatch(/^-0(\.0+)?$/);
          const frac = text.split('.')[1];
          expect(frac?.length ?? 0).toBe(minorUnitExponent(cur));
        },
      ),
    );
  });
});

const CURRENCIES = ['INR', 'JPY', 'KWD', 'BHD', 'USD'];

describe('split invariants across currencies', () => {
  it('equal split: Σ == total, spread <= 1 minor unit, deterministic, nothing negative', () => {
    fc.assert(
      fc.property(
        memberIds(1, 9),
        fc.bigInt({ min: 0n, max: 10n ** 18n }),
        fc.constantFrom(...CURRENCIES),
        seeds(),
        (members, amount, currency, seed) => {
          const input = {
            amount,
            currency,
            params: { kind: 'equal' as const },
            participants: members,
            seed,
          };
          const shares = computeShares(input);
          expect(sumShares(shares)).toBe(amount);
          const vals = [...shares.values()];
          expect(vals.every((v) => v >= 0n)).toBe(true);
          expect(
            vals.reduce((a, b) => (a > b ? a : b)) - vals.reduce((a, b) => (a < b ? a : b)),
          ).toBeLessThanOrEqual(1n);
          expect(computeShares({ ...input, participants: [...members].reverse() })).toEqual(shares);
        },
      ),
    );
  });

  it('1 minor unit across 3 people goes to exactly one; 0 amount gives all zero', () => {
    const shares = computeShares({
      amount: 1n,
      currency: 'KWD',
      params: { kind: 'equal' },
      participants: ['a', 'b', 'c'],
      seed: 'x',
    });
    expect([...shares.values()].sort()).toEqual([0n, 0n, 1n]);
    const z = computeShares({
      amount: 0n,
      currency: 'JPY',
      params: { kind: 'equal' },
      participants: ['a', 'b', 'c'],
      seed: 'x',
    });
    expect([...z.values()]).toEqual([0n, 0n, 0n]);
    for (const v of z.values()) expect(Object.is(Number(v), 0)).toBe(true);
  });

  it('shares split: Σ == total and zero-weight members pay nothing', () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: 0n, max: 10n ** 15n }),
        fc.array(fc.integer({ min: 0, max: 50 }), { minLength: 2, maxLength: 7 }),
        seeds(),
        (amount, ws, seed) => {
          fc.pre(ws.some((w) => w > 0));
          const participants = ws.map((_, i) => `m${i}`);
          const weights = Object.fromEntries(ws.map((w, i) => [`m${i}`, w]));
          const shares = computeShares({
            amount,
            currency: 'JPY',
            params: { kind: 'shares', weights },
            participants,
            seed,
          });
          expect(sumShares(shares)).toBe(amount);
          ws.forEach((w, i) => {
            if (w === 0) expect(shares.get(`m${i}`)).toBe(0n);
          });
        },
      ),
    );
  });

  it('distributeProportionally handles zero weights, negative amounts, and sums exactly', () => {
    const zeroW = distributeProportionally(
      100n,
      new Map([
        ['a', 0n],
        ['b', 0n],
      ]),
      's',
    );
    expect([...zeroW.values()]).toEqual([0n, 0n]);
    fc.assert(
      fc.property(
        fc.bigInt({ min: -(10n ** 12n), max: 10n ** 12n }),
        fc.array(fc.bigInt({ min: 0n, max: 1000n }), { minLength: 1, maxLength: 6 }),
        (amount, ws) => {
          fc.pre(ws.some((w) => w > 0n));
          const out = distributeProportionally(
            amount,
            new Map(ws.map((w, i) => [`m${i}`, w])),
            'seed',
          );
          let total = 0n;
          for (const v of out.values()) total += v;
          expect(total).toBe(amount);
        },
      ),
    );
  });
});

describe('refunds and removed members', () => {
  it('a negative total is refused by every split kind (refunds are modelled as settlements/new bills)', () => {
    for (const params of [
      { kind: 'equal' as const },
      { kind: 'shares' as const, weights: { a: 1, b: 1 } },
    ]) {
      expect(() =>
        computeShares({
          amount: -100n,
          currency: 'INR',
          params,
          participants: ['a', 'b'],
          seed: 's',
        }),
      ).toThrow();
    }
  });

  it('percent split keeps the total exact for 0-decimal and 3-decimal currencies', () => {
    for (const currency of ['JPY', 'KWD']) {
      const shares = computeShares({
        amount: 1001n,
        currency,
        params: { kind: 'percent', basisPoints: { a: 3333, b: 3333, c: 3334 } },
        participants: ['a', 'b', 'c'],
        seed: 's',
      });
      expect(sumShares(shares)).toBe(1001n);
    }
  });

  it('a settlement that overpays flips the sign without breaking Σ == 0', () => {
    const shares = { a: 50n, b: 50n };
    const e = {
      id: 'e',
      currency: 'KWD',
      amount: 100n,
      date: '2026-01-01',
      payers: { a: 100n },
      shares,
    };
    const net = computeNetBalances([e], []);
    expect(net.get('KWD')?.get('b')).toBe(-50n);
    expect(simplify(net)).toEqual([{ from: 'b', to: 'a', currency: 'KWD', amount: 50n }]);
  });
});

describe('balances + settlement plan', () => {
  const idArb = fc.constantFrom('a', 'b', 'c', 'd', 'e');
  const expenseArb = fc.record({
    currency: fc.constantFrom('INR', 'JPY', 'KWD'),
    amount: fc.bigInt({ min: 0n, max: 10n ** 12n }),
    payer: idArb,
    members: fc.uniqueArray(idArb, { minLength: 1, maxLength: 5 }),
    removed: fc.boolean(),
  });

  it('balances sum to 0 per currency and the simplified plan settles everyone', () => {
    fc.assert(
      fc.property(fc.array(expenseArb, { maxLength: 12 }), (rows) => {
        const expenses = rows.map((r, i) => {
          const shares = computeShares({
            amount: r.amount,
            currency: r.currency,
            params: { kind: 'equal' },
            participants: r.members,
            seed: `e${i}`,
          });
          return {
            id: `e${i}`,
            currency: r.currency,
            amount: r.amount,
            date: '2026-01-01',
            payers: { [r.payer]: r.amount },
            shares: Object.fromEntries(shares),
            deletedAt: r.removed ? '2026-02-01' : null,
          };
        });
        const net = computeNetBalances(expenses, []);
        for (const total of balanceSums(net).values()) expect(total).toBe(0n);

        const plan = simplify(net);
        const after = new Map<string, bigint>();
        for (const [cur, per] of net) for (const [m, v] of per) after.set(`${cur}|${m}`, v);
        for (const t of plan) {
          expect(t.amount > 0n).toBe(true);
          expect(t.from).not.toBe(t.to);
          after.set(
            `${t.currency}|${t.from}`,
            (after.get(`${t.currency}|${t.from}`) ?? 0n) + t.amount,
          );
          after.set(`${t.currency}|${t.to}`, (after.get(`${t.currency}|${t.to}`) ?? 0n) - t.amount);
        }
        for (const v of after.values()) expect(v).toBe(0n);
        expect(simplify(net)).toEqual(plan);
      }),
    );
  });
});
