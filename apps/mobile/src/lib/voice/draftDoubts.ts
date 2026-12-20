/**
 * Which heard expenses have an amount worth asking about, and what to offer.
 * One entry per doubted draft key, from {@link amountCandidates}; none for clear ones.
 */

import { amountCandidates } from './amountCandidates';

export interface DoubtRow {
  key: string;
  /** Minor units; null when there is no valid amount (asked elsewhere). */
  amountMinor: bigint | null;
  scale: bigint;
  /** The amounts the recogniser's other readings gave for this row, in its order. */
  alternativeAmounts: readonly bigint[];
  /** The person's usual for this kind of spend, when known. */
  typicalMinor?: bigint | null;
}

export function scanDoubts(heard: string, rows: readonly DoubtRow[]): Record<string, bigint[]> {
  const out: Record<string, bigint[]> = {};
  for (const row of rows) {
    if (row.amountMinor === null) continue;
    const options = amountCandidates({
      heard,
      amountMinor: row.amountMinor,
      scale: row.scale,
      alternativeAmounts: row.alternativeAmounts,
      typicalMinor: row.typicalMinor,
    });
    if (options) out[row.key] = options;
  }
  return out;
}
