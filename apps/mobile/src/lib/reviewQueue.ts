/**
 * Approvals that wait a few seconds before they are sent, so Undo can simply cancel them.
 * Pure (timers and callbacks only): the screen supplies `send` and hears about each item's result.
 * Anything still waiting is mirrored to `persist`, so a killed app can send it on the next start.
 */

export interface ReviewItem {
  readonly entryId: string;
  readonly to: 'approved' | 'rejected';
  readonly version: number;
  readonly note?: string;
}

interface Batch {
  readonly items: readonly ReviewItem[];
  readonly timer: ReturnType<typeof setTimeout>;
}

export interface ReviewQueue {
  /** Hold these items for `delayMs`, then send them. */
  add: (items: readonly ReviewItem[]) => void;
  /** Cancel everything still waiting; returns the entry ids that were held. */
  undoAll: () => string[];
  /** Send everything still waiting now (leaving the screen). */
  flush: () => void;
  /** Send items recovered from storage straight away. */
  recover: (items: readonly ReviewItem[]) => void;
  waiting: () => ReviewItem[];
}

export function createReviewQueue(opts: {
  delayMs: number;
  /** Resolves when the change is queued for sync; rejects when it cannot be. */
  send: (item: ReviewItem) => Promise<unknown>;
  /** One call per item, on its own result: `error` is set when sending failed. */
  onSettled: (entryId: string, error?: unknown) => void;
  persist?: (waiting: ReviewItem[]) => void;
}): ReviewQueue {
  const batches = new Set<Batch>();
  const waiting = (): ReviewItem[] => [...batches].flatMap((b) => [...b.items]);
  const sync = (): void => opts.persist?.(waiting());
  const sendItems = (items: readonly ReviewItem[]): void => {
    for (const item of items)
      opts.send(item).then(
        () => opts.onSettled(item.entryId),
        (error: unknown) => opts.onSettled(item.entryId, error ?? new Error('failed')),
      );
  };
  const release = (batch: Batch): void => {
    clearTimeout(batch.timer);
    batches.delete(batch);
  };
  return {
    add(items) {
      if (items.length === 0) return;
      const batch: Batch = {
        items,
        timer: setTimeout(() => {
          release(batch);
          sync();
          sendItems(items);
        }, opts.delayMs),
      };
      batches.add(batch);
      sync();
    },
    undoAll() {
      const ids = waiting().map((i) => i.entryId);
      for (const b of [...batches]) release(b);
      sync();
      return ids;
    },
    flush() {
      const items = waiting();
      for (const b of [...batches]) release(b);
      sync();
      sendItems(items);
    },
    recover: sendItems,
    waiting,
  };
}

/** Where waiting decisions are kept: per signed-in person, so another account on this phone never sees them. */
export const reviewStoreKey = (viewerId: string, groupId: string): string =>
  `company-review-waiting:${viewerId}:${groupId}`;

/** The key older builds used (no person in it): its contents are dropped, never sent. */
export const legacyReviewStoreKey = (groupId: string): string =>
  `company-review-waiting:${groupId}`;

/** Saved decisions, keeping only well-formed ones. */
export function parseWaiting(raw: string | null): ReviewItem[] {
  try {
    const list: unknown = JSON.parse(raw ?? '[]');
    return Array.isArray(list)
      ? list.filter(
          (i): i is ReviewItem =>
            !!i &&
            typeof i.entryId === 'string' &&
            (i.to === 'approved' || i.to === 'rejected') &&
            typeof i.version === 'number',
        )
      : [];
  } catch {
    return [];
  }
}
