/**
 * As many plausible bills as a test needs, from a seed. Same seed, same bills:
 * nothing here reads the clock or `Math.random`.
 */

import { computeShares, type SplitParams } from '../../../src/split/index.js';
import { testUuid } from './people.js';
import type { TestExpense, TestGroup } from './scenarios.js';

/** mulberry32, the generator `packages/db/scripts/seed-demo.mjs` uses. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DESCRIPTIONS = ['Lunch', 'اللبن والخبز', 'டீ', 'चाय', '電車', 'Gasolina', 'Café crème'];

/** `count` bills for `group`: equal and weighted splits, one or two payers, several currencies. */
export function generateExpenses(
  group: Pick<TestGroup, 'id' | 'members' | 'currency'>,
  options: { seed: number; count: number; currencies?: readonly string[] },
): TestExpense[] {
  const random = seededRandom(options.seed);
  const int = (lo: number, hi: number) => lo + Math.floor(random() * (hi - lo + 1));
  const pick = <T>(list: readonly T[]): T => list[int(0, list.length - 1)]!;
  const ids = group.members.map((member) => member.id);
  const currencies = options.currencies ?? [group.currency, 'JPY', 'KWD', 'INR', 'USD'];

  return Array.from({ length: options.count }, (_, i): TestExpense => {
    const id = testUuid(0xf000 + (options.seed & 0xfff), i + 1);
    const currency = pick(currencies);
    const amount = BigInt(int(1, 500_000));
    const first = int(0, ids.length - 1);
    const size = int(1, ids.length);
    const participants = Array.from({ length: size }, (_, k) => ids[(first + k) % ids.length]!);
    const params: SplitParams =
      random() < 0.7
        ? { kind: 'equal' }
        : { kind: 'shares', weights: Object.fromEntries(participants.map((p) => [p, int(1, 5)])) };
    const payer = pick(ids);
    const second = pick(ids);
    const part = second === payer ? 0n : amount / 3n;
    return {
      id,
      groupId: group.id,
      description: pick(DESCRIPTIONS),
      category: null,
      date: `2026-${String(int(1, 12)).padStart(2, '0')}-${String(int(1, 28)).padStart(2, '0')}`,
      currency,
      amount,
      params,
      participants,
      payers: part > 0n ? { [payer]: amount - part, [second]: part } : { [payer]: amount },
      shares: Object.fromEntries(
        computeShares({ amount, currency, params, participants, seed: id }),
      ),
      deletedAt: null,
    };
  });
}
