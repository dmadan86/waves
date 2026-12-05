/**
 * The question chips on the Home ask card, picked on the device from what Home already holds.
 * No merchant names: a chip names a category or a general question only.
 */

import type { PersonalTxn } from '@waves/core';

import { spendEntries } from '@/lib/calm/weekPace';

export type AskChip =
  { kind: 'up'; category: string; pct: number } | { kind: 'where' } | { kind: 'subs' };

/** Fewer entries than this this month and there is nothing worth asking about yet. */
const MIN_ENTRIES = 3;
const MIN_UP_PCT = 15;

const prevMonthOf = (month: string): string => {
  const total = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 2;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
};

function byCategory(txns: readonly PersonalTxn[]): Map<string, bigint> {
  const out = new Map<string, bigint>();
  for (const e of txns) {
    if (e.category) out.set(e.category, (out.get(e.category) ?? 0n) + e.amount);
  }
  return out;
}

export function chooseAskChips(input: {
  txns: readonly PersonalTxn[];
  currency: string;
  /** YYYY-MM-DD. */
  today: string;
  /** Repeating payments exist (rules or bills). */
  hasRepeating: boolean;
}): AskChip[] {
  const { txns, currency, today, hasRepeating } = input;
  const month = today.slice(0, 7);
  const now = spendEntries(txns, currency, `${month}-01`, today);
  if (now.length < MIN_ENTRIES) return [];
  const prevMonth = prevMonthOf(month);
  const before = byCategory(spendEntries(txns, currency, `${prevMonth}-01`, `${prevMonth}-31`));
  // The biggest category among those up by more than the threshold.
  let up: AskChip | null = null;
  let upSpent = 0n;
  for (const [category, spent] of byCategory(now)) {
    const was = before.get(category) ?? 0n;
    if (was <= 0n || spent <= was || spent <= upSpent) continue;
    const pct = Number(((spent - was) * 100n) / was);
    if (pct > MIN_UP_PCT) {
      up = { kind: 'up', category, pct };
      upSpent = spent;
    }
  }
  const chips: AskChip[] = up ? [up] : [];
  chips.push({ kind: 'where' });
  if (hasRepeating) chips.push({ kind: 'subs' });
  return chips;
}
