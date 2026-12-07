/**
 * Who paid how much, for the expense form. The arithmetic is @waves/core's
 * (`rebalancePayers`, `validatePayers`); this only feeds it what a person typed.
 *
 * A typed figure is a fact and stays exactly as typed; everybody else shares
 * what is left evenly. One payer always carries the whole bill.
 */

import {
  PayerProblemCode,
  rebalancePayers,
  validatePayers,
  type CurrencyCode,
  type PayerProblem,
} from '@waves/core';

import { parseAmountText } from '@/lib/amount';

export interface ResolvedPayers {
  readonly payers: Map<string, bigint>;
  /** Null when the payers are writable. */
  readonly problem: PayerProblem | null;
  /** A payer's typed text could not be read as an amount. */
  readonly unreadable?: boolean;
}

export function resolvePayers(input: {
  amount: bigint;
  selected: readonly string[];
  /** Raw text per payer; a blank or unreadable entry is not locked. */
  typed: Readonly<Record<string, string>>;
  currency: CurrencyCode;
  seed: string;
}): ResolvedPayers {
  const selected = [...new Set(input.selected)];
  if (selected.length === 0) {
    return { payers: new Map(), problem: validatePayers(input.amount, new Map()) };
  }
  if (selected.length === 1) {
    const payers = new Map([[selected[0]!, input.amount]]);
    return { payers, problem: validatePayers(input.amount, payers) };
  }
  const current = new Map<string, bigint>();
  const locked = new Set<string>();
  let unreadable = false;
  for (const id of selected) {
    const text = input.typed[id];
    if (text === undefined || text.trim() === '') continue;
    const minor = parseAmountText(text, input.currency);
    if (minor === null) {
      // Typed but not an amount: never quietly treated as blank, which would
      // let Save record a different split from the one on screen.
      unreadable = true;
      continue;
    }
    current.set(id, minor);
    locked.add(id);
  }
  // Everyone typed in: nothing is left to absorb a remainder, and the sum is checked as typed.
  const payers = rebalancePayers({
    amount: input.amount,
    selected,
    current,
    locked,
    seed: input.seed,
  });
  return {
    payers,
    problem: unreadable
      ? { code: PayerProblemCode.Negative, delta: 0n }
      : validatePayers(input.amount, payers),
    unreadable,
  };
}

/** Which key of the form's strings words a payer problem. */
export function payerProblemKey(
  problem: PayerProblem,
  unreadable = false,
): 'short' | 'over' | 'none' | 'negative' | 'unreadable' {
  if (unreadable) return 'unreadable';
  switch (problem.code) {
    case PayerProblemCode.Short:
      return 'short';
    case PayerProblemCode.Over:
      return 'over';
    case PayerProblemCode.Negative:
      return 'negative';
    default:
      return 'none';
  }
}
