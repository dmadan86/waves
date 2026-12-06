/**
 * The request id of a recorded payment, derived from what the payment IS (B-259).
 *
 * Two phones that record the same payment while offline (the payer taps "I paid", the payee
 * taps "Mark received") used to mint a random id each, and so made two payments. Derived from
 * the payment itself, both phones send the same id, and the database's idempotency on
 * `client_mutation_id` collapses them into one row (the payee's repeat confirms it).
 *
 * `known` is how many settlements with the identical group, payer, payee, currency, amount and
 * day the phone already holds, of ANY status (a withdrawn one counts too, or a new payment
 * would reuse the withdrawn one's id and be swallowed). Two phones with the same view agree
 * on it; a genuine second payment of the same amount on the same day, made after the first
 * has synced, sees `known + 1` and gets its own id. Pure and exact: the amount is a bigint of
 * minor units, hashed as text, never converted.
 */

import { sha256 } from '@noble/hashes/sha2.js';

export interface SettlementIntent {
  readonly groupId: string;
  readonly from: string;
  readonly to: string;
  readonly currency: string;
  readonly amount: bigint;
  /** The day the money moved, YYYY-MM-DD. */
  readonly paidAt: string;
  /** Identical settlements already known on this phone, any status. */
  readonly known: number;
}

export function settlementIntentId(intent: SettlementIntent): string {
  const text = [
    'waves.settlement.v1',
    intent.groupId,
    intent.from,
    intent.to,
    intent.currency.toUpperCase(),
    intent.amount.toString(),
    intent.paidAt,
    String(intent.known),
  ].join('|');
  const bytes = sha256(new TextEncoder().encode(text)).slice(0, 16);
  // A name-based UUID: version 5 and the RFC variant bits, so it is a valid uuid to the database.
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** How many of `rows` are the same payment as `intent` (before `known` is set): any status. */
export function knownSettlements(
  rows: readonly {
    group_id: string;
    from_member_id: string;
    to_member_id: string;
    currency: string;
    amount: string;
    paid_at?: string | null;
  }[],
  intent: Omit<SettlementIntent, 'known'>,
): number {
  return rows.filter(
    (row) =>
      row.group_id === intent.groupId &&
      row.from_member_id === intent.from &&
      row.to_member_id === intent.to &&
      row.currency.toUpperCase() === intent.currency.toUpperCase() &&
      row.amount === intent.amount.toString() &&
      row.paid_at === intent.paidAt,
  ).length;
}
