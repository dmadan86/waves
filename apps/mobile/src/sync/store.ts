/**
 * The durable half of the offline client (ADR-005).
 *
 * ADR-005 asks for a SQLite mirror of the user's groups, a mutation queue that
 * survives a forced kill, and drafts that autosave on every keystroke. That is
 * exactly what this file provides — and nothing else: no decisions about what
 * to sync or when, which live in `engine.ts` and, for the rules worth
 * property-testing, in @waves/core.
 *
 * There are two implementations behind one interface. Native gets real SQLite.
 * Web gets an AsyncStorage-backed store, because expo-sqlite's web build needs
 * cross-origin isolation headers that the dev server and a plain static export
 * do not send — and a guest opening an invite link (ADR-006) should not meet a
 * blank screen because of it. Both are exercised by the same engine.
 */

import type { e2ee, MirrorRow, QueuedMutation, SyncTable } from '@waves/core';

import type { RetainedWork } from './retention';

export interface StoredRow {
  table: SyncTable;
  id: string;
  groupId: string;
  seq: number;
  row: MirrorRow;
}

/** One end-to-end encrypted couple record's merge state (hlcs and tombstone included). */
export interface E2eeRecordRow {
  groupId: string;
  id: string;
  kind: string;
  state: e2ee.RecordState;
}

/** A message waiting to be sent to the partner's devices. `msg` is opaque to the store. */
export interface E2eeOutboxRow {
  id: string;
  groupId: string;
  msg: unknown;
  createdAt: string;
}

/** Highest accepted v3 sender counter (and a bounded window of seen ones) per group and device. */
export interface E2eeCounterRow {
  groupId: string;
  deviceId: string;
  max: number;
  seen: number[];
}

/** One phone-only Personal CRDT record (`state` is a core `PState`, opaque to the store). */
export interface PersonalLocalRow {
  id: string;
  kind: string;
  state: unknown;
}

export interface LocalStore {
  ready(): Promise<void>;
  /** Open the file and fetch the key ahead of the first read, so launch does not wait for them in series. Never rejects. */
  warm?(): Promise<void>;
  /** Background re-seal of older-format values; native only, a no-op until the write format flips. */
  migrateSealing?(): Promise<void>;
  putRows(rows: readonly StoredRow[]): Promise<void>;
  /**
   * The mirror rows. `home` is everything Home paints from; `deferred` is the
   * heavy tables only company/activity/inbox screens read; omitted is both.
   */
  readRows(scope?: 'home' | 'deferred'): Promise<StoredRow[]>;
  /** Delete mirror rows that are no longer readable by this account (a company reassignment). */
  deleteRows(keys: readonly { table: SyncTable; id: string }[]): Promise<void>;
  readCursors(): Promise<Record<string, number>>;
  writeCursors(cursors: Record<string, number>): Promise<void>;
  readQueue(): Promise<QueuedMutation[]>;
  writeQueue(queue: readonly QueuedMutation[]): Promise<void>;
  /** Add one mutation at the end of the stored queue, leaving the rest untouched. Optional: callers fall back to `writeQueue`. */
  appendQueue?(mutation: QueuedMutation): Promise<void>;
  readDraft<T>(key: string): Promise<T | null>;
  writeDraft(key: string, value: unknown): Promise<void>;
  clearDraft(key: string): Promise<void>;
  listDrafts(): Promise<{ key: string; value: unknown; savedAt: string }[]>;
  /**
   * Drop every mirror row and cursor for one group, and replace the queue with
   * `queue` (the group's still-unsent edits removed), as one durable step.
   * Leaving a group hides it server-side (RLS), so a pull can never again report
   * it — the client has to forget it locally or it lingers on the dashboard
   * forever, and a half-applied purge would leave the queue replaying against a
   * group the mirror no longer has.
   */
  forgetGroup(groupId: string, queue: readonly QueuedMutation[]): Promise<void>;
  /** Signing out must leave nothing of the previous account behind. */
  reset(): Promise<void>;
  /**
   * A session that ended without anybody asking for it (see `retention.ts`).
   *
   * Drops the mirror and the cursors — the server's copy of the ledger, which
   * it will hand back on the next sign-in — and keeps the queue, the drafts and
   * the encryption key that opens them, because nothing else holds those. The
   * owner is stamped in the same transaction: work that cannot say whose it is
   * can never be adopted, so writing the stamp and clearing the mirror have to
   * commit together or not at all.
   */
  retainUnsent(ownerId: string, retainedAt: string): Promise<void>;
  /** Whose the retained work is, or null when nothing is being held. */
  readRetained(): Promise<RetainedWork | null>;
  /** Adopted: the same account came back, and the queue is theirs again. */
  clearRetained(): Promise<void>;
  /**
   * The couple space (end-to-end encrypted, phone-only). These tables hold the only copy
   * of the records, so `forgetGroup`, `reset` and `retainUnsent` never touch them; only
   * `wipeE2ee` (sign-out) does.
   */
  readE2eeRecords(): Promise<E2eeRecordRow[]>;
  readE2eePending(): Promise<[string, e2ee.PendingOp[]][]>;
  writeE2eePending(groupId: string, pending: readonly e2ee.PendingOp[]): Promise<void>;
  /** Upsert records, add outbox rows, pending ops and replay counters in ONE transaction. */
  writeE2eeRecords(
    rows: readonly E2eeRecordRow[],
    outbox?: readonly E2eeOutboxRow[],
    counters?: readonly E2eeCounterRow[],
    pending?: readonly (readonly [string, readonly e2ee.PendingOp[]])[],
  ): Promise<void>;
  readE2eeCounters(): Promise<E2eeCounterRow[]>;
  writeE2eeCounters(rows: readonly E2eeCounterRow[]): Promise<void>;
  replaceE2eeGroup(groupId: string, rows: readonly E2eeRecordRow[]): Promise<void>;
  readE2eeOutbox(): Promise<E2eeOutboxRow[]>;
  deleteE2eeOutbox(ids: readonly string[]): Promise<void>;
  updateE2eeOutbox(row: E2eeOutboxRow): Promise<void>;
  wipeE2ee(): Promise<void>;
  /** Phone-only Personal store (flag `personal_local_store`). Optional so older fakes still fit. */
  readPersonalLocal?(): Promise<PersonalLocalRow[]>;
  /** Upsert whole records in one transaction. */
  writePersonalLocal?(rows: readonly PersonalLocalRow[]): Promise<void>;
  /** Drop every phone-only Personal row (another owner's leftovers). */
  clearPersonalLocal?(): Promise<void>;
}

/**
 * Resolved by Metro per platform: `driver.web.ts` on web, `driver.ts` on
 * native. The split is not stylistic — a static `expo-sqlite` import pulls its
 * WASM build into the web bundle even behind a `Platform.OS` check, and that
 * build needs cross-origin isolation headers a static export cannot send.
 */
export { createLocalStore } from './driver';
