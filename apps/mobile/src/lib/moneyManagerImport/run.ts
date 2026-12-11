/**
 * Writing a Money Manager import into the private ledger, and taking it back.
 *
 * Each entry is one queued change, exactly as if it had been typed in (ADR-005):
 * durable on the phone the moment it is queued, sent whenever there is signal.
 * The work is done in chunks with a frame between them, so a 20,000-row history
 * keeps the progress bar moving and the Cancel button answering.
 *
 * An entry whose id is already on this phone is left alone. The ids come from
 * the file (see `parseMoneyManagerRows`), so this is what makes importing the
 * same export twice a no-op — and it covers ids the person has since deleted,
 * so an import never brings back something they removed on purpose. It also
 * never overwrites an entry they edited after the first import.
 */

import type { MmRecord } from '@waves/core';

export const MM_CHUNK_SIZE = 500;

export interface MmWriteDeps {
  /** Queue one record (resolves once it is on disk). */
  readonly upsert: (record: MmRecord) => Promise<void>;
  /** Every personal record id this phone knows, deletions included. */
  readonly existing: ReadonlySet<string>;
  readonly onProgress?: (done: number, total: number) => void;
  readonly isCancelled?: () => boolean;
  /** Let the screen paint between chunks. */
  readonly yieldToUi?: () => Promise<void>;
  readonly chunkSize?: number;
}

export interface MmWriteResult {
  /** Ids this run created, in order: exactly what Undo removes. */
  readonly written: readonly string[];
  /** Entries a previous import (or the person) already has. */
  readonly alreadyThere: number;
  readonly cancelled: boolean;
}

export async function writeMmRecords(
  records: readonly MmRecord[],
  deps: MmWriteDeps,
): Promise<MmWriteResult> {
  const chunkSize = Math.max(1, deps.chunkSize ?? MM_CHUNK_SIZE);
  const fresh = records.filter((record) => !deps.existing.has(record.recordId));
  const alreadyThere = records.length - fresh.length;
  const written: string[] = [];
  deps.onProgress?.(0, fresh.length);
  for (let start = 0; start < fresh.length; start += chunkSize) {
    if (deps.isCancelled?.()) return { written, alreadyThere, cancelled: true };
    for (const record of fresh.slice(start, start + chunkSize)) {
      await deps.upsert(record);
      written.push(record.recordId);
    }
    deps.onProgress?.(written.length, fresh.length);
    await deps.yieldToUi?.();
  }
  return { written, alreadyThere, cancelled: false };
}

export interface MmUndoDeps {
  /** Queue the deletion of one record. */
  readonly remove: (recordId: string) => Promise<void>;
  readonly onProgress?: (done: number, total: number) => void;
  readonly yieldToUi?: () => Promise<void>;
  readonly chunkSize?: number;
}

/** Delete exactly the entries one import created. Returns how many were removed. */
export async function undoMmImport(ids: readonly string[], deps: MmUndoDeps): Promise<number> {
  const chunkSize = Math.max(1, deps.chunkSize ?? MM_CHUNK_SIZE);
  let done = 0;
  deps.onProgress?.(0, ids.length);
  for (let start = 0; start < ids.length; start += chunkSize) {
    for (const id of ids.slice(start, start + chunkSize)) {
      await deps.remove(id);
      done += 1;
    }
    deps.onProgress?.(done, ids.length);
    await deps.yieldToUi?.();
  }
  return done;
}
