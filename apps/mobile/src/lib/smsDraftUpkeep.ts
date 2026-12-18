/**
 * Keeps device-only drafts (statement rows) honest after they are written.
 *
 * Held drafts: a draft placed in a group is hidden from Review but not filed
 * until its expense is on the server (`smsLocalDrafts.heldOutcome`). If the
 * expense is refused and discarded, the draft comes back.
 *
 * A plain function with everything it touches handed in, so it is tested
 * without a device; `useSmsDraftUpkeep.ts` is the React wiring. (The one-time
 * move of synced bank-message drafts was removed with the SMS feature.)
 */

import type { QueuedMutation } from '@waves/core';

import type { DraftCache } from './smsDraftCache';
import { heldOutcome } from './smsLocalDrafts';

export interface ReconcileInput {
  readonly ownerId: string;
  readonly drafts: DraftCache;
  /** Is this expense id in the mirror — confirmed by the server? */
  readonly isConfirmed: (expenseId: string) => boolean;
  readonly queue: readonly QueuedMutation[];
  /** Changes with every completed sync (`lastSyncedAt`). */
  readonly syncMark: string | null;
  /**
   * Drafts seen with their expense missing, and every distinct sync mark seen
   * since. Kept by the caller across runs.
   */
  readonly missing: Map<string, (string | null)[]>;
}

/**
 * Completed syncs a held draft must stay missing through, after the one it
 * was first found missing in, before it is reopened. Two, so a sync that ran
 * before the expense's group was pulled cannot bring a draft back beside the
 * expense it already became.
 */
export const REOPEN_AFTER_SYNCS = 2;

/** File drafts whose expense landed; reopen ones whose expense was discarded. */
export async function reconcileHeld(input: ReconcileInput): Promise<void> {
  if (!input.ownerId) return;
  const held = await input.drafts.heldDrafts(input.ownerId);
  const confirmed = new Set(
    held.map((draft) => draft.expenseId).filter((expenseId) => input.isConfirmed(expenseId)),
  );
  for (const draft of held) {
    const outcome = heldOutcome(draft, confirmed, input.queue);
    if (outcome === 'file') {
      input.missing.delete(draft.captureId);
      await input.drafts.file(input.ownerId, draft.captureId);
      continue;
    }
    if (outcome === 'wait') {
      input.missing.delete(draft.captureId);
      continue;
    }
    const marks = input.missing.get(draft.captureId) ?? [];
    if (!marks.includes(input.syncMark)) marks.push(input.syncMark);
    input.missing.set(draft.captureId, marks);
    if (marks.length > REOPEN_AFTER_SYNCS) {
      input.missing.delete(draft.captureId);
      await input.drafts.reopen(input.ownerId, draft.captureId);
    }
  }
}
