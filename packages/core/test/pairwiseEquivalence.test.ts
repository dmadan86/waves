/**
 * `computePairwiseBalances` was rewritten for speed. The reference below is the
 * implementation it replaced, kept verbatim: for any ledger, well formed or not,
 * the two must return the same edges in the same order.
 */

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { computePairwiseBalances, isLive, pairwiseForExpense } from '../src/balances/balances.js';
import {
  isSettled,
  SettlementStatus,
  type BalanceOptions,
  type ExpenseSnapshot,
  type PairwiseEdge,
  type SettlementSnapshot,
} from '../src/balances/types.js';
import { computeShares } from '../src/split/computeShares.js';

function reference(
  expenses: readonly ExpenseSnapshot[],
  settlements: readonly SettlementSnapshot[],
  options: BalanceOptions = {},
): PairwiseEdge[] {
  const ledger = new Map<string, bigint>();
  const record = (currency: string, from: string, to: string, amount: bigint): void => {
    if (amount === 0n || from === to) return;
    const forward = `${currency}\0${from}\0${to}`;
    const backward = `${currency}\0${to}\0${from}`;
    if (ledger.has(backward)) {
      ledger.set(backward, (ledger.get(backward) ?? 0n) - amount);
      return;
    }
    ledger.set(forward, (ledger.get(forward) ?? 0n) + amount);
  };
  for (const expense of expenses) {
    if (!isLive(expense)) continue;
    for (const edge of pairwiseForExpense(expense)) {
      record(expense.currency, edge.from, edge.to, edge.amount);
    }
  }
  for (const settlement of settlements) {
    if (!isSettled(settlement.status, options)) continue;
    record(settlement.currency, settlement.to, settlement.from, settlement.amount);
  }
  const edges: PairwiseEdge[] = [];
  for (const [key, amount] of ledger) {
    if (amount === 0n) continue;
    const [currency = '', left = '', right = ''] = key.split('\0');
    edges.push(
      amount > 0n
        ? { from: left, to: right, currency, amount }
        : { from: right, to: left, currency, amount: -amount },
    );
  }
  edges.sort(
    (a, b) =>
      a.currency.localeCompare(b.currency) ||
      a.from.localeCompare(b.from) ||
      a.to.localeCompare(b.to),
  );
  return edges;
}

const members = ['b7', 'a1', 'C3', '10', '2', 'e 5'];
const member = fc.constantFrom(...members);
const currency = fc.constantFrom('INR', 'USD', 'JPY');
const deletedAt = fc.constantFrom(null, null, null, undefined, '2026-03-02T00:00:00Z');

/** Shares that add up, one to three payers: what the ledger really holds. */
const balancedExpense: fc.Arbitrary<ExpenseSnapshot> = fc
  .record({
    id: fc.uuid(),
    amount: fc.bigInt({ min: 0n, max: 10_000_000n }),
    currency,
    participants: fc.uniqueArray(member, { minLength: 1 }),
    payers: fc.uniqueArray(member, { minLength: 1, maxLength: 3 }),
    deletedAt,
  })
  .map(({ payers, participants, ...rest }) => {
    const equal = (people: string[], seed: string) =>
      Object.fromEntries(
        computeShares({
          amount: rest.amount,
          currency: rest.currency,
          params: { kind: 'equal' },
          participants: people,
          seed,
        }),
      );
    return {
      ...rest,
      date: '2026-03-01',
      payers: equal(payers, `${rest.id}p`),
      shares: equal(participants, rest.id),
    };
  });

/** Anything at all: negative amounts, nobody paying, sides that do not match. */
const anyAmounts = fc.dictionary(member, fc.bigInt({ min: -500n, max: 500n }), { maxKeys: 5 });
const malformedExpense: fc.Arbitrary<ExpenseSnapshot> = fc.record({
  id: fc.uuid(),
  amount: fc.bigInt({ min: 0n, max: 500n }),
  currency,
  payers: anyAmounts,
  shares: anyAmounts,
  date: fc.constant('2026-03-01'),
  deletedAt,
});

const settlement: fc.Arbitrary<SettlementSnapshot> = fc.record({
  id: fc.uuid(),
  from: member,
  to: member,
  currency,
  amount: fc.bigInt({ min: 0n, max: 1_000_000n }),
  status: fc.constantFrom(...Object.values(SettlementStatus)),
  at: fc.constant('2026-03-03T00:00:00Z'),
});

const settlements = fc.array(settlement, { maxLength: 8 });

describe('computePairwiseBalances against the implementation it replaced', () => {
  it('gives the same edges in the same order for real ledgers', () => {
    fc.assert(
      fc.property(
        fc.array(balancedExpense, { maxLength: 25 }),
        settlements,
        fc.boolean(),
        (expenses, paid, includePending) => {
          expect(computePairwiseBalances(expenses, paid, { includePending })).toEqual(
            reference(expenses, paid, { includePending }),
          );
        },
      ),
      { numRuns: 500 },
    );
  });

  it('gives the same edges for malformed bills too', () => {
    fc.assert(
      fc.property(
        fc.array(fc.oneof(balancedExpense, malformedExpense), { maxLength: 12 }),
        settlements,
        (expenses, paid) => {
          expect(computePairwiseBalances(expenses, paid)).toEqual(reference(expenses, paid));
        },
      ),
      { numRuns: 1000 },
    );
  });

  it('matches on one large group, 2,000 bills between 12 people', () => {
    const people = Array.from({ length: 12 }, (_, i) => `member-${(i * 7) % 12}`);
    const expenses = Array.from({ length: 2000 }, (_, i): ExpenseSnapshot => {
      const amount = BigInt((i * 7919) % 500_000);
      return {
        id: `e${i}`,
        amount,
        currency: i % 9 === 0 ? 'USD' : 'INR',
        payers: { [people[i % 12] as string]: amount },
        shares: Object.fromEntries(
          computeShares({
            amount,
            currency: 'INR',
            params: { kind: 'equal' },
            participants: people.slice(0, 2 + (i % 11)),
            seed: `e${i}`,
          }),
        ),
        date: '2026-03-01',
        deletedAt: null,
      };
    });
    expect(computePairwiseBalances(expenses, [])).toEqual(reference(expenses, []));
  });
});
