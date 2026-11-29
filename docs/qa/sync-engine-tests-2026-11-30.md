# Sync engine data-loss tests (2026-11-30)

New file: `apps/mobile/test/syncEngineDataLoss.test.ts` (13 tests, shared fake network, fake `sync` and in-memory disk as in `syncEngine.test.ts`). Core queue rules were already well covered by `packages/core/test/sync.property.test.ts` and `offlineDurability.test.ts`; these cover the engine wiring around them.

## Covered

- Ordering: FIFO within a group, failed head holds its own group only.
- Backoff: 2s then 4s, nothing sent early, resend carries the same id, stamp and payload.
- Partial batch: applied dropped, refused kept and blocking its group, unanswered kept.
- Refusals: never resent on their own, survive a relaunch, retry sends them again.
- Kill mid-push: relaunch resends the same id; a `duplicate` answer drains it.
- Delete vs edit: stale older copy cannot undo a tombstone; an offline edit of a deleted expense stays as a visible refusal; higher server seq wins.
- Clock: a future-stamped change still sends; a clock moved back does not stall a backoff.

## Bugs found and fixed

1. `apps/mobile/src/sync/engine.ts` `enqueue` (about line 500): before hydration the in-memory queue is empty, so the write replaced the queue an earlier launch left on disk (mutations from a kill mid-push or offline work were lost). Now hydrates first.
2. `packages/core/src/sync/queue.ts` `scanQueue` (about line 585): `nextAttemptAt` is an absolute time, so after the phone clock moved back (or was corrected) a backing-off mutation could wait hours or days, holding its whole group. A wait beyond the 5 minute cap is now treated as due. Two core tests used an unrealistic 10,000 s wait and were changed to 100 s.

## Latent issues, followed up

- `runFlush` taking the server's cursors: not a bug, and the server's value must win. When one table is cut off at a page the server pins the group cursor below rows it already sent from another table; keeping the higher local cursor would skip the cut-off rows for good. Pinned by a test and a comment.
- `persist` and `deleted: true`: real once the server sends the flag (memory dropped the row, disk kept it, a relaunch brought it back with the cursor already past it). `persist` now deletes those rows from disk, last change per row wins. Test failed before the fix. No server change.
