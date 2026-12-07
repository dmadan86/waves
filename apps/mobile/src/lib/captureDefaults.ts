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

// Per signed-in user: a shared phone must not show one person's notes to the next.
const PAYMENT_KEY = (viewerId: string): string => `capture.lastPayment.${viewerId}`;
const AGAIN_KEY = (viewerId: string): string => `capture.again.${viewerId}`;
const METHODS: readonly string[] = ['cash', 'upi', 'credit', 'debit', 'forex'];
const KEEP = 20;
/** How many "Again" chips the sheet offers. */
export const AGAIN_CHIPS = 3;

/** The space a payment method is remembered for: a group id, or 'personal'. */
export async function lastPaymentFor(
  viewerId: string,
  space: string,
): Promise<PaymentMethod | null> {
  try {
    const raw = await AsyncStorage.getItem(PAYMENT_KEY(viewerId));
    const found = (raw ? (JSON.parse(raw) as Record<string, unknown>) : {})[space];
    return typeof found === 'string' && METHODS.includes(found) ? (found as PaymentMethod) : null;
  } catch {
    return null;
  }
}

export async function noteLastPayment(
  viewerId: string,
  space: string,
  method: PaymentMethod,
): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(PAYMENT_KEY(viewerId));
    const all = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    await AsyncStorage.setItem(PAYMENT_KEY(viewerId), JSON.stringify({ ...all, [space]: method }));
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

export async function loadAgain(viewerId: string): Promise<AgainEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(AGAIN_KEY(viewerId));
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

export async function noteAgain(viewerId: string, entry: AgainEntry): Promise<void> {
  if (!/^\d+$/.test(entry.amount) || BigInt(entry.amount) <= 0n) return;
  try {
    await AsyncStorage.setItem(
      AGAIN_KEY(viewerId),
      JSON.stringify(withAgain(await loadAgain(viewerId), entry)),
    );
  } catch {
    // A chip lost, nothing more.
  }
}
