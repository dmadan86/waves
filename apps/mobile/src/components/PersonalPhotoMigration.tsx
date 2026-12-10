/**
 * Moves the Personal receipt photos still on the server onto this phone, in the
 * background, once (see `lib/personalPhotoMigration`). Mounted once under the tabs.
 * Waits for this session's first sync so an empty mirror is never read as "nothing
 * to move", and re-runs on queue changes so a landed update frees its server copy.
 * Reads the rows from the engine when a pass runs rather than through a hook, so it
 * costs nothing per render once the move is done.
 */
import { useEffect, useRef } from 'react';

import { materialisePersonalRecords } from '@waves/core';

import { useViewerId } from '@/lib/auth';
import { readPendingMoves } from '@/lib/pendingMoves';
import { isPhotoMigrationDone, runPhotoMigrationPass } from '@/lib/personalPhotoMigration';
import { syncEngine, useLastSyncedAt, useSync } from '@/sync';

export function PersonalPhotoMigration(): null {
  const { queue, mutate, hasSynced } = useSync();
  const ownerId = useViewerId();
  // Each landed sync is a chance for a moved entry to have come back pointing at its local copy.
  const syncedAt = useLastSyncedAt();
  const running = useRef(false);
  const again = useRef(false);

  useEffect(() => {
    if (!ownerId || !hasSynced) return;
    if (running.current) {
      again.current = true;
      return;
    }
    running.current = true;
    void (async () => {
      try {
        do {
          again.current = false;
          if (await isPhotoMigrationDone(ownerId)) return;
          await runPhotoMigrationPass({
            ownerId,
            records: () => {
              const { mirror, queue: q } = syncEngine.getState();
              return materialisePersonalRecords(mirror, q, { ownerId, includeDeleted: true });
            },
            queue: () => syncEngine.getState().queue,
            rejectedIds: () =>
              new Set(syncEngine.getState().rejected.map((r) => r.clientMutationId)),
            mutate: (kind, scope, payload) => mutate(kind, scope, payload),
            busyIds: async () => new Set((await readPendingMoves()).map((m) => m.personalId)),
          });
        } while (again.current);
      } finally {
        running.current = false;
      }
    })();
  }, [ownerId, hasSynced, queue, syncedAt, mutate]);

  return null;
}
