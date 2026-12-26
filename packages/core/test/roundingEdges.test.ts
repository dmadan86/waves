/**
 * Rounding at the edges: fewer minor units than people, lopsided weights,
 * totals past what a double can hold, FX ties, and a settle-up that has to land
 * on exactly zero. The ordinary cases live in split.*, itemisedRounding, fx and
 * balances.property; this file holds only what those leave out.
 */

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  balanceSums,
  computeNetBalances,
  computePairwiseBalances,
  netFromPairwise,
} from '../src/balances/balances.js';
import { toSettleExpense, toSettleExpenses } from '../src/balances/convert.js';
import {
  SettlementStatus,
  type ExpenseSnapshot,
  type NetBalances,
  type SettlementSnapshot,
} from '../src/balances/types.js';
import { rescalePayers } from '../src/group/recurring.js';
import { convert, rateFromAmounts, rateFromDecimal, toFxRecord } from '../src/money/fx.js';
import { MAX_AMOUNT_MINOR } from '../src/money/input.js';
import { money } from '../src/money/money.js';
import { simplify } from '../src/simplify/simplify.js';
import { computeShares, sumShares } from '../src/split/computeShares.js';
import { rebalancePayers } from '../src/split/payers.js';
import { dropRemovedParticipants } from '../src/split/removed.js';
import type { ShareMap, SplitParams } from '../src/split/types.js';
import { parseSplitParams, serialiseSplitParams } from '../src/split/wire.js';

const PEOPLE = ['a', 'b', 'c', 'd', 'e'];
const SEEDS = Array.from({ length: 200 }, (_, index) => `expense-${index}`);

const split = (
  amount: bigint,
  params: SplitParams,
  participants: readonly string[] = PEOPLE,
  seed = 'expense-1',
  currency = 'INR',
): ShareMap => computeShares({ amount, currency, params, participants, seed });

const values = (shares: ShareMap): bigint[] => [...shares.values()];
const sorted = (shares: ShareMap): bigint[] =>
  values(shares).sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));

const BASIS_POINTS = { a: 3333, b: 3333, c: 3332, d: 1, e: 1 };

/** Each kind that divides a total by itself, over five people. */
const DIVIDING: readonly [string, (amount: bigint) => SplitParams][] = [
  ['equal', () => ({ kind: 'equal' })],
  ['percent', () => ({ kind: 'percent', basisPoints: BASIS_POINTS })],
  ['shares', () => ({ kind: 'shares', weights: { a: 1, b: 2, c: 0.5, d: 3, e: 1 } })],
  ['adjustment', () => ({ kind: 'adjustment', adjustments: {} })],
  [
    'itemized',
    (amount) => ({ kind: 'itemized', items: [{ total: amount }], claims: { 0: PEOPLE } }),
  ],
  ['units', () => ({ kind: 'units', units: { u1: ['a', 'b'], u2: ['c', 'd'], e: ['e'] } })],
];

describe('fewer minor units than people', () => {
  it.each(DIVIDING)('%s: hands out whole units, one each, never a negative', (_name, params) => {
    for (const currency of ['INR', 'JPY', 'KWD']) {
      for (const seed of SEEDS.slice(0, 40)) {
        const one = split(1n, params(1n), PEOPLE, seed, currency);
        expect(sorted(one)).toEqual([0n, 0n, 0n, 0n, 1n]);
        const none = split(0n, params(0n), PEOPLE, seed, currency);
        expect(values(none)).toEqual([0n, 0n, 0n, 0n, 0n]);
      }
    }
  });

  it('gives a zero weight nothing even when there are units to spare', () => {
    for (const seed of SEEDS) {
      const shares = split(
        2n,
        { kind: 'shares', weights: { a: 0, b: 1, c: 1, d: 1 } },
        PEOPLE,
        seed,
      );
      expect(shares.get('a')).toBe(0n);
      expect(shares.get('e')).toBe(0n); // on the bill, but given no weight at all
      expect(sumShares(shares)).toBe(2n);
    }
  });

  it('spreads one yen over families without splitting it', () => {
    const units = { u1: ['a', 'b', 'c'], u2: ['d', 'e'] };
    for (const params of [
      { kind: 'units', units },
      { kind: 'units', units, bySize: true, memberWeights: { c: 0.5 } },
      { kind: 'units', units, mode: 'percent', basisPoints: { u1: 5000, u2: 5000 } },
      { kind: 'units', units, mode: 'exact', amounts: { u1: 1n, u2: 0n } },
    ] as SplitParams[]) {
      expect(sorted(split(1n, params, PEOPLE, 's', 'JPY'))).toEqual([0n, 0n, 0n, 0n, 1n]);
    }
  });

  it('shares one minor unit of tax, tip or discount without driving anyone negative', () => {
    // Four people had one unit each; the fifth claimed only a free line.
    const items = [...Array.from({ length: 4 }, () => ({ total: 1n })), { total: 0n }];
    const claims = { 0: ['a'], 1: ['b'], 2: ['c'], 3: ['d'], 4: ['e'] };
    for (const seed of SEEDS) {
      const off = split(3n, { kind: 'itemized', items, claims, discounts: 1n }, PEOPLE, seed);
      expect(sorted(off)).toEqual([0n, 0n, 1n, 1n, 1n]);
      expect(off.get('e')).toBe(0n);
      const tip = split(5n, { kind: 'itemized', items, claims, tip: 1n }, PEOPLE, seed);
      expect(sorted(tip)).toEqual([0n, 1n, 1n, 1n, 2n]);
      expect(tip.get('e')).toBe(0n);
    }
  });
});

describe('discounts up to the whole bill', () => {
  it('never charges less than nothing, whatever the discount and the lines', () => {
    fc.assert(
      fc.property(
        fc.array(fc.bigInt({ min: 0n, max: 50n }), { minLength: 1, maxLength: 6 }),
        fc.nat(1000),
        fc.string({ minLength: 1, maxLength: 12 }),
        (totals, cut, seed) => {
          const sum = totals.reduce((x, y) => x + y, 0n);
          const discounts = (sum * BigInt(cut)) / 1000n;
          const claims = Object.fromEntries(
            totals.map((_, i) => [i, PEOPLE.filter((_p, p) => p === i % 5 || (p + i) % 3 === 0)]),
          );
          const shares = split(
            sum - discounts,
            { kind: 'itemized', items: totals.map((total) => ({ total })), claims, discounts },
            PEOPLE,
            seed,
          );
          expect(sumShares(shares)).toBe(sum - discounts);
          for (const share of values(shares)) expect(share >= 0n).toBe(true);
        },
      ),
      { numRuns: 400 },
    );
  });

  it('a discount equal to the bill leaves everyone at zero', () => {
    const shares = split(0n, {
      kind: 'itemized',
      items: [{ total: 101n }, { total: 7n }],
      claims: { 0: ['a', 'b', 'c'], 1: ['d', 'e'] },
      taxes: 11n,
      discounts: 119n,
    });
    expect(values(shares)).toEqual([0n, 0n, 0n, 0n, 0n]);
  });
});

describe('lopsided weights and very large totals', () => {
  it('keeps the smallest weight against the largest one the wire allows', () => {
    const params = parseSplitParams(
      JSON.parse(
        JSON.stringify(
          serialiseSplitParams({ kind: 'shares', weights: { a: 1_000_000, b: 0.01 } }),
        ),
      ),
    );
    // b's exact part is amount / 100,000,001.
    expect(split(100_000_001n, params, ['a', 'b'])).toEqual(
      new Map([
        ['a', 100_000_000n],
        ['b', 1n],
      ]),
    );
    for (const seed of SEEDS) {
      const small = split(100n, params, ['a', 'b'], seed);
      expect(sumShares(small)).toBe(100n);
      expect((small.get('b') ?? 0n) <= 1n).toBe(true);
    }
  });

  it('stays within one minor unit of the exact share, for any weights and any size of total', () => {
    const totals = fc.oneof(
      fc.bigInt({ min: 0n, max: 12n }),
      fc.constantFrom(MAX_AMOUNT_MINOR, 2n ** 53n - 1n, 2n ** 53n + 1n, 2n ** 63n - 1n),
      fc.bigInt({ min: 0n, max: 10n ** 24n }),
    );
    const centi = fc.oneof(
      fc.constantFrom(0, 1, 100_000_000),
      fc.integer({ min: 0, max: 100_000_000 }),
    );
    fc.assert(
      fc.property(
        totals,
        fc.array(centi, { minLength: 1, maxLength: 5 }),
        fc.string({ minLength: 1, maxLength: 12 }),
        (amount, weights, seed) => {
          const total = weights.reduce((x, y) => x + y, 0);
          fc.pre(total > 0);
          const people = PEOPLE.slice(0, weights.length);
          const shares = split(
            amount,
            {
              kind: 'shares',
              weights: Object.fromEntries(people.map((id, i) => [id, weights[i]! / 100])),
            },
            people,
            seed,
          );
          expect(sumShares(shares)).toBe(amount);
          people.forEach((id, i) => {
            const off = shares.get(id)! * BigInt(total) - amount * BigInt(weights[i]!);
            expect((off < 0n ? -off : off) <= BigInt(total)).toBe(true);
          });
        },
      ),
      { numRuns: 500 },
    );
  });
});

describe('who takes the leftover', () => {
  it.each(DIVIDING.filter(([name]) => name !== 'units'))(
    '%s: the expense id moves the odd units, never the floors',
    (_name, params) => {
      const amount = 10_003n;
      const runs = SEEDS.map((seed) => split(amount, params(amount), PEOPLE, seed));
      for (const id of PEOPLE) {
        const seen = runs.map((shares) => shares.get(id)!);
        const low = seen.reduce((x, y) => (y < x ? y : x));
        const high = seen.reduce((x, y) => (y > x ? y : x));
        // Everybody takes an odd unit on some expense and is spared on another.
        expect(high - low).toBe(1n);
      }
      SEEDS.forEach((seed, i) => {
        const again = split(amount, params(amount), [...PEOPLE].reverse(), seed);
        for (const id of PEOPLE) expect(again.get(id)).toBe(runs[i]!.get(id));
      });
    },
  );
});

describe('editing a bill', () => {
  it('raising the total by one minor unit adds one unit to exactly one person', () => {
    for (const seed of SEEDS.slice(0, 50)) {
      for (let amount = 0n; amount < 12n; amount += 1n) {
        const before = split(amount, { kind: 'equal' }, PEOPLE, seed);
        const after = split(amount + 1n, { kind: 'equal' }, PEOPLE, seed);
        const moved = PEOPLE.map((id) => after.get(id)! - before.get(id)!);
        expect(moved.filter((delta) => delta === 1n)).toHaveLength(1);
        expect(moved.filter((delta) => delta === 0n)).toHaveLength(4);
      }
    }
  });

  it('dropping someone who left keeps the total whenever the bill can be redone', () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: 0n, max: 30n }),
        fc.constantFrom(...PEOPLE),
        fc.constantFrom(...DIVIDING),
        fc.string({ minLength: 1, maxLength: 12 }),
        (amount, leaver, [, make], seed) => {
          const params = make(amount);
          const shares = split(amount, params, PEOPLE, seed);
          const out = dropRemovedParticipants(params, PEOPLE, new Set([leaver]), shares);
          if (out.status !== 'resplit') {
            // Only a split that names its people's parts may ask for a re-check.
            expect(['equal', 'shares']).not.toContain(params.kind);
            return;
          }
          const next = split(amount, out.params, out.participants, seed);
          expect(sumShares(next)).toBe(amount);
          expect(next.has(leaver)).toBe(false);
        },
      ),
      { numRuns: 500 },
    );
  });

  it('shares out what the typed payers left, even when it is less than one unit each', () => {
    for (const seed of SEEDS) {
      const payers = rebalancePayers({
        amount: 100n,
        selected: PEOPLE,
        current: new Map([['a', 98n]]),
        locked: new Set(['a']),
        seed,
      });
      expect(payers.get('a')).toBe(98n);
      expect(sorted(payers)).toEqual([0n, 0n, 1n, 1n, 98n]);
    }
  });

  it('rescales several payers onto a total smaller than their number', () => {
    expect(rescalePayers({ a: 1n, b: 5n, c: 1n }, 2n)).toEqual({ a: 0n, b: 2n, c: 0n });
    expect(rescalePayers({ a: 1n, b: MAX_AMOUNT_MINOR }, 1n)).toEqual({ a: 0n, b: 1n });
    fc.assert(
      fc.property(
        fc.array(fc.bigInt({ min: 1n, max: MAX_AMOUNT_MINOR }), { minLength: 1, maxLength: 5 }),
        fc.bigInt({ min: 0n, max: MAX_AMOUNT_MINOR }),
        (paid, amount) => {
          const out = rescalePayers(
            Object.fromEntries(paid.map((p, i) => [PEOPLE[i]!, p])),
            amount,
          );
          expect(Object.values(out).reduce((x, y) => x + y, 0n)).toBe(amount);
          for (const value of Object.values(out)) expect(value >= 0n).toBe(true);
        },
      ),
    );
  });
});

// ─────────────────────────────────────────────────────────── exchange rates ──

const bill = (
  over: Partial<ExpenseSnapshot> & Pick<ExpenseSnapshot, 'amount'>,
): ExpenseSnapshot => ({
  id: 'e',
  currency: 'JPY',
  date: '2026-12-01',
  payers: { a: over.amount },
  shares: { a: over.amount },
  ...over,
});
const fx = (decimal: string, from: string, to: string) =>
  toFxRecord(rateFromDecimal(decimal, from, to, { ts: '2026-12-01T00:00:00Z' }));
const total = (sides: Readonly<Record<string, bigint>>): bigint =>
  Object.values(sides).reduce((x, y) => x + y, 0n);

describe('conversion ties', () => {
  it('rounds an exact half up and one unit under it down, across three exponents', () => {
    const par = rateFromDecimal('1', 'KWD', 'JPY');
    expect(convert(money(500n, 'KWD'), par).minor).toBe(1n);
    expect(convert(money(499n, 'KWD'), par).minor).toBe(0n);
    expect(convert(money(1500n, 'KWD'), par).minor).toBe(2n); // away from zero, not to even
    expect(convert(money(2500n, 'KWD'), par).minor).toBe(3n);
    // A half that a double would lose: 2^60 + 1 halves.
    const half = rateFromDecimal('0.5', 'INR', 'USD');
    expect(convert(money(2n ** 60n + 1n, 'INR'), half).minor).toBe(2n ** 59n + 1n);
  });

  it('gives a tied unit to the smaller id, and the same total to both sides', () => {
    // 1 + 1 yen at 0.0025 = 0.25 paise each: the bill is half a paisa, so one.
    const settled = toSettleExpense(
      bill({
        amount: 2n,
        payers: { c: 2n },
        shares: { b: 1n, a: 1n },
        fx: fx('0.0025', 'JPY', 'INR'),
      }),
      'INR',
    );
    expect(settled.amount).toBe(1n);
    expect(settled.payers).toEqual({ c: 1n });
    expect(settled.shares).toEqual({ a: 1n, b: 0n });
  });

  it('a bill worth less than half a minor unit settles as nothing, for everyone', () => {
    const settled = toSettleExpense(
      bill({
        amount: 3n,
        payers: { a: 2n, b: 1n },
        shares: { a: 1n, b: 1n, c: 1n },
        fx: fx('0.0016', 'JPY', 'INR'),
      }),
      'INR',
    );
    expect(settled.amount).toBe(0n);
    expect(Object.values(settled.payers)).toEqual([0n, 0n]);
    expect(Object.values(settled.shares)).toEqual([0n, 0n, 0n]);
  });

  it('never hands a converted unit to somebody whose share was zero', () => {
    fc.assert(
      fc.property(
        fc.array(fc.bigInt({ min: 0n, max: 5n }), { minLength: 2, maxLength: 5 }),
        fc.bigInt({ min: 1n, max: 2000n }),
        fc.bigInt({ min: 1n, max: 2000n }),
        fc.constantFrom('JPY', 'USD', 'KWD'),
        (parts, num, den, currency) => {
          const amount = parts.reduce((x, y) => x + y, 0n);
          const settled = toSettleExpense(
            bill({
              amount,
              currency,
              payers: { z: amount },
              shares: Object.fromEntries(parts.map((part, i) => [PEOPLE[i]!, part])),
              fx: { ...fx('1', currency, 'INR'), num: String(num), den: String(den) },
            }),
            'INR',
          );
          expect(total(settled.shares)).toBe(settled.amount);
          expect(total(settled.payers)).toBe(settled.amount);
          parts.forEach((part, i) => {
            if (part === 0n) expect(settled.shares[PEOPLE[i]!]).toBe(0n);
          });
        },
      ),
      { numRuns: 500 },
    );
  });

  it('a rate implied by a card statement gives back exactly what was charged', () => {
    const code = fc.constantFrom('INR', 'JPY', 'KWD', 'USD', 'VND');
    const minor = fc.bigInt({ min: 1n, max: MAX_AMOUNT_MINOR });
    fc.assert(
      fc.property(code, code, minor, minor, (from, to, spent, charged) => {
        fc.pre(from !== to);
        const rate = rateFromAmounts(money(spent, from), money(charged, to));
        expect(convert(money(spent, from), rate)).toEqual(money(charged, to));
      }),
    );
  });
});

// ───────────────────────────────────────────────────────────── settling up ──

const paid = (
  transfers: readonly { from: string; to: string; currency: string; amount: bigint }[],
): SettlementSnapshot[] =>
  transfers.map((transfer, index) => ({
    ...transfer,
    id: `s${index}`,
    status: SettlementStatus.Confirmed,
    at: '2026-12-02T00:00:00Z',
  }));

const expectSquare = (net: NetBalances): void => {
  // Nobody dropped: a member missing from the result would look settled.
  expect(net.size).toBeGreaterThan(0);
  for (const perMember of net.values()) {
    for (const balance of perMember.values()) expect(balance).toBe(0n);
  }
};

describe('settling up leaves no residue', () => {
  interface LedgerRow {
    amount: bigint;
    currency: string;
    kind: (typeof DIVIDING)[number];
    payers: string[];
    rate: string;
  }
  const ledger: fc.Arbitrary<LedgerRow[]> = fc.array(
    fc.record({
      amount: fc.oneof(
        fc.bigInt({ min: 0n, max: 9n }),
        fc.bigInt({ min: 0n, max: MAX_AMOUNT_MINOR }),
      ),
      currency: fc.constantFrom('INR', 'JPY', 'KWD', 'USD'),
      kind: fc.constantFrom(...DIVIDING),
      payers: fc.uniqueArray(fc.constantFrom(...PEOPLE), { minLength: 1, maxLength: 3 }),
      rate: fc.constantFrom('0.0025', '0.333333', '1', '91.25', '271.8281'),
    }),
    { minLength: 1, maxLength: 10 },
  );
  const toBills = (rows: readonly LedgerRow[]): ExpenseSnapshot[] =>
    rows.map((row, index) =>
      bill({
        id: `e${index}`,
        amount: row.amount,
        currency: row.currency,
        payers: Object.fromEntries(
          split(row.amount, { kind: 'equal' }, row.payers, `e${index}`, row.currency),
        ),
        shares: Object.fromEntries(
          split(row.amount, row.kind[1](row.amount), PEOPLE, `e${index}`, row.currency),
        ),
        fx: row.currency === 'INR' ? null : fx(row.rate, row.currency, 'INR'),
      }),
    );

  it('paying the suggested plan, or every direct debt, squares every member to zero', () => {
    fc.assert(
      fc.property(ledger, fc.boolean(), (rows, converts) => {
        const bills = toSettleExpenses(toBills(rows), converts ? 'INR' : null);
        const net = computeNetBalances(bills, []);
        for (const sum of balanceSums(net).values()) expect(sum).toBe(0n);
        if (converts) expect([...net.keys()]).toEqual(['INR']);

        expectSquare(computeNetBalances(bills, paid(simplify(net))));

        const debts = paid(computePairwiseBalances(bills, []));
        expectSquare(computeNetBalances(bills, debts));
        expect(computePairwiseBalances(bills, debts)).toEqual([]);
      }),
      { numRuns: 300 },
    );
  });

  it('paying in uneven parts ends at zero, and the pairwise ledger agrees at every step', () => {
    const bills = [
      bill({
        amount: 100n,
        currency: 'KWD',
        payers: { a: 100n },
        shares: Object.fromEntries(split(100n, { kind: 'equal' }, ['a', 'b', 'c'], 's', 'KWD')),
      }),
    ];
    const settlements: SettlementSnapshot[] = [];
    for (const debt of computePairwiseBalances(bills, [])) {
      let left = debt.amount;
      while (left > 0n) {
        const part = left / 3n + 1n;
        settlements.push({
          ...paid([{ ...debt, amount: part }])[0]!,
          id: `s${settlements.length}`,
        });
        left -= part;
        const net = computeNetBalances(bills, settlements).get('KWD')!;
        const fromEdges = netFromPairwise(computePairwiseBalances(bills, settlements)).get('KWD');
        for (const [member, balance] of net) expect(fromEdges?.get(member) ?? 0n).toBe(balance);
      }
    }
    expectSquare(computeNetBalances(bills, settlements));
    expect(computePairwiseBalances(bills, settlements)).toEqual([]);
  });
});
