/**
 * Smart defaults for adding an expense, kept on this device like
 * `recentDestinations` (a habit of yours, not ledger state: no column, no sync).
 *
 *  - The payment method last used in each space (a group, or the private
 *    ledger), so a card payer is not reset to cash every time.
 *  - The last few expenses typed, for the quick sheet's "Again" chips.
 *
 * Fire-and-forget writes: a failed write costs a default, never an expense.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import type { CategoryMeta, PaymentMethod } from '@waves/core';

import type { DestinationKey } from '@/lib/recentDestinations';

const PAYMENT_KEY = 'capture.lastPayment';
const AGAIN_KEY = 'capture.again';
const METHODS: readonly string[] = ['cash', 'upi', 'credit', 'debit', 'forex'];
const KEEP = 20;
/** How many "Again" chips the sheet offers. */
export const AGAIN_CHIPS = 3;

/** The space a payment method is remembered for: a group id, or 'personal'. */
export async function lastPaymentFor(space: string): Promise<PaymentMethod | null> {
  try {
    const raw = await AsyncStorage.getItem(PAYMENT_KEY);
    const found = (raw ? (JSON.parse(raw) as Record<string, unknown>) : {})[space];
    return typeof found === 'string' && METHODS.includes(found) ? (found as PaymentMethod) : null;
  } catch {
    return null;
  }
}

export async function noteLastPayment(space: string, method: PaymentMethod): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(PAYMENT_KEY);
    const all = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    await AsyncStorage.setItem(PAYMENT_KEY, JSON.stringify({ ...all, [space]: method }));
  } catch {
    // A default lost, nothing more.
  }
}

/** One expense worth repeating. `amount` is minor units as text (a bigint does not survive JSON). */
export interface AgainEntry {
  dest: DestinationKey;
  amount: string;
  currency: string;
  note: string;
  category: string | null;
  categoryMeta: CategoryMeta | null;
}

const sameAs = (a: AgainEntry, b: AgainEntry): boolean =>
  a.dest === b.dest &&
  a.amount === b.amount &&
  a.currency === b.currency &&
  a.note.trim().toLowerCase() === b.note.trim().toLowerCase();

/** Pure: `entry` moved to the front, deduplicated, capped. */
export function withAgain(current: readonly AgainEntry[], entry: AgainEntry): AgainEntry[] {
  return [entry, ...current.filter((other) => !sameAs(other, entry))].slice(0, KEEP);
}

export async function loadAgain(): Promise<AgainEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(AGAIN_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter(
          (x): x is AgainEntry =>
            typeof x?.dest === 'string' &&
            typeof x.amount === 'string' &&
            /^\d+$/.test(x.amount) &&
            typeof x.currency === 'string' &&
            typeof x.note === 'string',
        )
      : [];
  } catch {
    return [];
  }
}

export async function noteAgain(entry: AgainEntry): Promise<void> {
  if (!/^\d+$/.test(entry.amount) || BigInt(entry.amount) <= 0n) return;
  try {
    await AsyncStorage.setItem(AGAIN_KEY, JSON.stringify(withAgain(await loadAgain(), entry)));
  } catch {
    // A chip lost, nothing more.
  }
}
