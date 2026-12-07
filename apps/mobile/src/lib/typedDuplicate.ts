/**
 * Is this typed expense already in the group? Asks the receipt duplicate
 * checker (same name, day, currency and amount). It only suggests: the form
 * shows one soft line and never blocks Save.
 */
import { findDuplicateReceipt, type DedupeReceipt } from '@waves/core';

import type { ExpenseRow } from '@/data/types';

export function typedDuplicate(input: {
  rows: readonly ExpenseRow[];
  description: string;
  date: string;
  currency: string;
  amount: bigint;
  /** The expense being saved or edited: it is never its own duplicate (it lands in `rows` the moment it saves). */
  excludeId?: string;
}): DedupeReceipt | null {
  const merchant = input.description.trim();
  // A nameless amount on the same day is too common to call a duplicate.
  if (!merchant || input.amount <= 0n || input.amount > BigInt(Number.MAX_SAFE_INTEGER)) {
    return null;
  }
  const existing: DedupeReceipt[] = [];
  for (const row of input.rows) {
    const v = row.currentVersion;
    if (!v || row.deleted_at || row.id === input.excludeId) continue;
    existing.push({
      id: row.id,
      merchant: v.description,
      date: v.expense_date,
      currency: v.currency,
      totalMinor: Number(v.amount),
    });
  }
  const hit = findDuplicateReceipt(
    { merchant, date: input.date, currency: input.currency, totalMinor: Number(input.amount) },
    existing,
    { tolerance: 0 }, // typed money is exact: 10.00 is not 10.01
  );
  return hit?.match ?? null;
}
