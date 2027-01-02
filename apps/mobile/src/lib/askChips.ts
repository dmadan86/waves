/**
 * The question chips on the Home ask card and the Ask Waves chat's top row, picked on the device
 * from what the phone already holds. No merchant names: a chip names a category or a general question only.
 */

import type { PersonalTxn } from '@waves/core';

import { spendEntries } from '@/lib/calm/weekPace';

export type AskChip =
  | { kind: 'up'; category: string; pct: number }
  | { kind: 'where' }
  | { kind: 'subs' }
  | { kind: 'biggest' }
  | { kind: 'month' }
  | { kind: 'owed' };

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

/** The biggest category up by more than the threshold against last month, or null. */
function categoryUp(
  txns: readonly PersonalTxn[],
  currency: string,
  today: string,
): { category: string; pct: number } | null {
  const month = today.slice(0, 7);
  const now = spendEntries(txns, currency, `${month}-01`, today);
  const prevMonth = prevMonthOf(month);
  const before = byCategory(spendEntries(txns, currency, `${prevMonth}-01`, `${prevMonth}-31`));
  let up: { category: string; pct: number } | null = null;
  let upSpent = 0n;
  for (const [category, spent] of byCategory(now)) {
    const was = before.get(category) ?? 0n;
    if (was <= 0n || spent <= was || spent <= upSpent) continue;
    const pct = Number(((spent - was) * 100n) / was);
    if (pct > MIN_UP_PCT) {
      up = { category, pct };
      upSpent = spent;
    }
  }
  return up;
}

const enoughThisMonth = (txns: readonly PersonalTxn[], currency: string, today: string): boolean =>
  spendEntries(txns, currency, `${today.slice(0, 7)}-01`, today).length >= MIN_ENTRIES;

export function chooseAskChips(input: {
  txns: readonly PersonalTxn[];
  currency: string;
  /** YYYY-MM-DD. */
  today: string;
  /** Repeating payments exist (rules or bills). */
  hasRepeating: boolean;
  /** A shared space's Home: its chat reads the group's spend, not who owes whom. */
  shared?: boolean;
}): AskChip[] {
  const { txns, currency, today, hasRepeating } = input;
  if (!enoughThisMonth(txns, currency, today)) return [];
  const up = categoryUp(txns, currency, today);
  const chips: AskChip[] = up ? [{ kind: 'up', ...up }] : [];
  chips.push({ kind: 'where' });
  if (hasRepeating) chips.push({ kind: 'subs' });
  chips.push({ kind: 'biggest' }, { kind: 'month' });
  if (!input.shared) chips.push({ kind: 'owed' });
  return chips;
}

/** A chip on the Ask Waves chat's top row. Each one is answered on the phone. */
export type ChatChip =
  | { kind: 'month' }
  | { kind: 'dues' }
  | { kind: 'owed' }
  | { kind: 'up'; category: string; pct: number }
  | { kind: 'where' };

/**
 * The chat's top row, picked from what the phone holds: this month's spending
 * (always), upcoming dues when a repeating payment exists, who owes me when
 * somebody does, and a category that went up. "Where my money went" joins once
 * there is enough spend this month to break down.
 */
export function chooseChatChips(input: {
  txns: readonly PersonalTxn[];
  currency: string;
  /** YYYY-MM-DD. */
  today: string;
  /** Repeating payments exist (rules or bills). */
  hasRepeating: boolean;
  /** Somebody owes the person money right now. */
  someoneOwes: boolean;
}): ChatChip[] {
  const { txns, currency, today } = input;
  const chips: ChatChip[] = [{ kind: 'month' }];
  if (input.hasRepeating) chips.push({ kind: 'dues' });
  if (input.someoneOwes) chips.push({ kind: 'owed' });
  if (enoughThisMonth(txns, currency, today)) {
    const up = categoryUp(txns, currency, today);
    if (up) chips.push({ kind: 'up', ...up });
    chips.push({ kind: 'where' });
  }
  return chips;
}
