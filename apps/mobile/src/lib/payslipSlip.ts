/** The slip a paid wage row may offer: one per payment, only once that payment has synced. */

export interface SlipKey {
  /** The wage payment entry's id. */
  readonly id: string;
  readonly memberId: string;
  readonly start: string;
  readonly end: string;
}

/**
 * The slip for this person in the period on screen. It must be a payment made in this session, its
 * entry must exist and be synced (not still waiting to reach the server), and its dates must fall
 * in the period shown, so switching period never offers another period's slip.
 */
export function syncedSlip<S extends SlipKey>(
  slips: ReadonlyMap<string, S>,
  memberId: string,
  range: { start: string; end: string },
  entries: readonly { id: string; pending?: boolean; deleted?: boolean }[],
): S | undefined {
  for (const slip of slips.values()) {
    if (slip.memberId !== memberId || slip.end < range.start || slip.start > range.end) continue;
    const entry = entries.find((e) => e.id === slip.id);
    if (entry && !entry.pending && !entry.deleted) return slip;
  }
  return undefined;
}
