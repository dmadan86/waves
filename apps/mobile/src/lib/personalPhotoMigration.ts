/**
 * The one-time move of Personal receipt photos off the server and onto this phone.
 *
 * Per entry, in this order, and never out of it:
 *   1. download the server copy into this phone's folder;
 *   2. check the file is there, is not empty and reads as an image;
 *   3. re-read the entry: still the same server key? (else drop the copy);
 *   4. queue the entry update to the local ref, and note it as pending;
 *   5. only once the entry is SEEN pointing at the local ref (the update landed and came back),
 *      delete the server copy (`pendingPhotoStep`).
 * A refused or lost update keeps the server copy and drops the local one; a later pass tries
 * again. The first device to finish wins; the others then see a local ref and show "on another
 * phone". A per-owner flag stops the rescans once nothing is left.
 *
 * Decisions live in `personalPhotosPure` (tested); this file only carries them out.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

import { MutationKind, personalScope } from '@waves/core';

import { deletePersonalPhoto, downloadPersonalPhoto } from './personalPhotos';
import {
  migrationDone,
  parsePendingMoves,
  pendingPhotoStep,
  planPhotoMigration,
  stillOnServerKey,
  withLocalRef,
  type PendingPhotoMove,
  type PhotoRecord,
} from './personalPhotosPure';
import { personalReceiptUrl, removePersonalReceipt } from './personalReceipt';

const PENDING_KEY = 'personalPhotos.pendingMoves';
const doneKey = (ownerId: string) => `personalPhotos.migrated.${ownerId}`;

/** A failed download is not retried for this long in this session. */
const RETRY_AFTER_MS = 10 * 60_000;
const lastTry = new Map<string, number>();
const doneOwners = new Set<string>();

export interface MigrationDeps {
  readonly ownerId: string;
  /** The owner's personal rows as they are now (tombstones included). */
  readonly records: () => readonly PhotoRecord[];
  readonly queue: () => readonly { clientMutationId: string; rejection?: unknown }[];
  /** Mutations the server refused, now out of the queue. */
  readonly rejectedIds: () => ReadonlySet<string>;
  readonly mutate: (
    kind: MutationKind,
    scope: string,
    payload: Record<string, unknown>,
  ) => Promise<string>;
  /** Entries with a "Move to family" in flight: it still reads their server copy. */
  readonly busyIds: () => Promise<ReadonlySet<string>>;
}

async function readPending(): Promise<PendingPhotoMove[]> {
  try {
    return parsePendingMoves(await AsyncStorage.getItem(PENDING_KEY));
  } catch {
    return [];
  }
}

async function writePending(moves: readonly PendingPhotoMove[]): Promise<void> {
  await AsyncStorage.setItem(PENDING_KEY, JSON.stringify(moves));
}

export async function isPhotoMigrationDone(ownerId: string): Promise<boolean> {
  if (doneOwners.has(ownerId)) return true;
  try {
    if ((await AsyncStorage.getItem(doneKey(ownerId))) === '1') {
      doneOwners.add(ownerId);
      return true;
    }
  } catch {
    // Treated as not done: a pass is harmless.
  }
  return false;
}

/** One best-effort pass. Never throws. The caller makes sure only one runs at a time. */
export async function runPhotoMigrationPass(deps: MigrationDeps): Promise<void> {
  const { ownerId } = deps;
  try {
    if (await isPhotoMigrationDone(ownerId)) return;
    const byId = (id: string) => deps.records().find((r) => r.id === id);

    // Finish (or undo) what earlier passes started.
    let pending = await readPending();
    const kept: PendingPhotoMove[] = [];
    for (const move of pending) {
      if (move.ownerId !== ownerId) {
        kept.push(move);
        continue;
      }
      const step = pendingPhotoStep(
        move,
        deps.queue(),
        byId(move.recordId),
        Date.now(),
        deps.rejectedIds(),
      );
      if (step === 'wait') kept.push(move);
      else if (step === 'commit') await removePersonalReceipt(ownerId, move.serverKey);
      else if (step === 'orphaned') {
        await removePersonalReceipt(ownerId, move.serverKey);
        deletePersonalPhoto(ownerId, move.localRef);
      } else deletePersonalPhoto(ownerId, move.localRef); // rollback: server copy stays
    }
    if (kept.length !== pending.length) await writePending(kept);
    pending = kept;

    // Start the entries still on the server.
    const candidates = planPhotoMigration(ownerId, deps.records(), pending, await deps.busyIds());
    if (migrationDone(ownerId, candidates, pending)) {
      await AsyncStorage.setItem(doneKey(ownerId), '1');
      doneOwners.add(ownerId);
      return;
    }
    if (candidates.length > 0) {
      // Respect the Wi-Fi-only setting for the downloads.
      const { networkPermits } = await import('@/lib/receiptQueue');
      if (!(await networkPermits())) return;
    }
    for (const c of candidates) {
      const tried = lastTry.get(c.recordId);
      if (tried !== undefined && Date.now() - tried < RETRY_AFTER_MS) continue;
      lastTry.set(c.recordId, Date.now());
      let localRef: string;
      try {
        const url = await personalReceiptUrl(c.serverKey);
        if (!url) continue;
        localRef = await downloadPersonalPhoto(ownerId, url);
      } catch {
        continue; // Not here yet (offline, already moved by another phone): try later.
      }
      // The entry may have changed during the download.
      const record = byId(c.recordId);
      if (!stillOnServerKey(record, c.serverKey)) {
        deletePersonalPhoto(ownerId, localRef);
        continue;
      }
      let cmid: string;
      try {
        cmid = await deps.mutate(MutationKind.PersonalUpsert, personalScope(ownerId), {
          recordId: record.id,
          recordKind: record.record_kind,
          data: withLocalRef(record.data, localRef),
        });
      } catch {
        // Not queued: the entry still points at the server copy, which stays.
        deletePersonalPhoto(ownerId, localRef);
        continue;
      }
      // From here the entry may point at the local copy: it is never deleted by this pass.
      // If this note is lost, the server copy is simply left behind (never the other way round).
      lastTry.delete(c.recordId);
      await writePending([
        ...(await readPending()),
        { ownerId, recordId: record.id, serverKey: c.serverKey, localRef, cmid, at: Date.now() },
      ]);
    }
  } catch {
    // Best effort; the next pass picks it up.
  }
}
