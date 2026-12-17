/**
 * Where the device-draft upkeep runs: mounted once at the root, renders nothing.
 *
 * `smsDraftUpkeep.ts` holds the job; this is only the effect that triggers it,
 * so it runs whichever screen is open.
 */

import { useEffect, useRef } from 'react';

import { SyncTable } from '@waves/core';

import { useAuth } from '@/lib/auth';
import { useLastSyncedAt, useSync } from '@/sync';

import { dropLegacySmsDrafts, purgeLegacySms } from './legacySmsCleanup';
import { smsDrafts } from './smsDraftStore';
import { reconcileHeld } from './smsDraftUpkeep';

export function useSmsDraftUpkeep(): void {
  const { session } = useAuth();
  const ownerId = session?.user?.id ?? '';
  const { mirror, queue } = useSync();
  const lastSyncedAt = useLastSyncedAt();
  const missing = useRef(new Map<string, (string | null)[]>());

  // Once per account per launch: clear what the removed bank-message reader left.
  useEffect(() => {
    if (!ownerId) return;
    void purgeLegacySms(ownerId)
      .catch(() => {})
      .then(() => dropLegacySmsDrafts(ownerId));
  }, [ownerId]);

  // Held drafts: removed once their expense is on the server, reopened if it
  // was discarded.
  useEffect(() => {
    if (!ownerId) return;
    void reconcileHeld({
      ownerId,
      drafts: smsDrafts,
      isConfirmed: (expenseId) => expenseId in (mirror.tables[SyncTable.Expenses] ?? {}),
      queue,
      syncMark: lastSyncedAt,
      missing: missing.current,
    }).catch(() => {});
  }, [ownerId, mirror, queue, lastSyncedAt]);
}

/** Mounted once at the root of the app. */
export function SmsDraftUpkeep(): null {
  useSmsDraftUpkeep();
  return null;
}
