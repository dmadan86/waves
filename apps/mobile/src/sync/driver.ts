/**
 * The native store: real SQLite, as ADR-005 asks for.
 *
 * Metro resolves this file everywhere except web, where `driver.web.ts` wins.
 *
 * Every public method goes through `Serial`. See that file for why: expo-sqlite
 * runs `withTransactionAsync` as a plain `BEGIN`/`COMMIT` pair on the shared
 * connection, so overlapping callers nest transactions, and the loser's
 * rollback discards the winner's work.
 */

import * as SQLite from 'expo-sqlite';

import { e2ee } from '@waves/core';
import type { MirrorRow, QueuedMutation, SyncTable } from '@waves/core';

import { reportHandled } from '@/lib/observability';
import { startupMark } from '@/lib/startupMarks';

import { DEFERRED_TABLES } from './deferredTables';
import { mapYielding } from './hydrateChunk';
import { DATABASE_NAME, migrateLegacyDatabaseFile } from './legacyDatabase';
import {
  destroyE2eeKey,
  destroyKey,
  encryptWith,
  isSealed,
  loadKey,
  openRow,
  openRows,
  sealRow,
  sealRows,
  v2Available,
  WRITE_V2,
} from './rowCipher';
import type { RetainedWork } from './retention';
import { Serial } from './serial';
import type {
  E2eeCounterRow,
  E2eeOutboxRow,
  E2eeRecordRow,
  LocalStore,
  PersonalLocalRow,
  StoredRow,
} from './store';

// The mirror stores the whole ledger; every `json` payload is sealed at rest
// (see rowCipher.ts). Bump when a step in `migrate` below needs to run again.
//   1 — seal pre-encryption plaintext.
//   2 — pull everything once more: the pull started carrying `fx` and
//       `receipt_id` on expense versions (#935), and cursors only ever hand
//       back what changed, so rows already mirrored would never get them.
//   3 — the couple e2ee tables (`e2ee_records`, `e2ee_outbox`). They are created by
//       SCHEMA below, so there is nothing to backfill; the bump records that this
//       file now has them.
const SCHEMA_VERSION = 4;

// Associated data bound into each sealed payload: the table plus the row's
// identity. It is authenticated, not encrypted, so a ciphertext copied to a
// different row (a different id/group/seq/key) fails to open. The exact same
// string must be produced on write and read. A unit-separator (\x1f) joins the
// parts — it never occurs in a UUID, an enum table name or an integer seq.
const AAD_SEP = '\x1f';
const mirrorAad = (table: string, id: string, groupId: string, seq: number): string =>
  ['mirror_rows', table, id, groupId, seq].join(AAD_SEP);
const queueAad = (clientMutationId: string, seq: number): string =>
  ['pending_mutations', clientMutationId, seq].join(AAD_SEP);
const draftAad = (key: string): string => ['drafts', key].join(AAD_SEP);
const e2eeRecordAad = (groupId: string, id: string): string =>
  ['e2ee_records', groupId, id].join(AAD_SEP);
const e2eeCounterAad = (groupId: string, deviceId: string): string =>
  ['e2ee_counters', groupId, deviceId].join(AAD_SEP);
const e2eePendingAad = (groupId: string): string => ['e2ee_pending', groupId].join(AAD_SEP);
const e2eeOutboxAad = (id: string, groupId: string): string =>
  ['e2ee_outbox', id, groupId].join(AAD_SEP);
const personalLocalAad = (id: string): string => ['personal_local', id].join(AAD_SEP);

/**
 * A row whose ciphertext will not open is skipped, not fatal.
 *
 * This used to wipe the whole database — every mirror row, every cursor, every
 * autosaved draft, the unsent mutation queue and the key itself — on the first
 * value that failed to decrypt. The realistic trigger is not corruption but an
 * Android backup/restore: `SharedPreferences` travels to the new device and the
 * Keystore entry does not, so `loadKey` mints a fresh DEK, the first AEAD tag
 * fails, and every expense entered offline is destroyed before anyone sees it.
 * A single truncated row did the same.
 *
 * So the reads below open row by row and drop only what will not open. An
 * unreadable row was already unreadable; deleting its neighbours turns a partial
 * loss into a total one. `pending_mutations` in particular is never deleted for
 * a read failure — see `writeQueue`, which preserves the rows it could not read
 * rather than replacing the table wholesale.
 *
 * Reported once per table per process: a cold start walks thousands of rows and
 * one lost key would otherwise be thousands of identical Sentry events.
 */
/** Prefix of an `e2ee_pending` row that could not be read and was set aside. */
const CORRUPT_PENDING = 'corrupt:';
const quarantineReported = new Set<string>();
function reportQuarantine(table: string, skipped: number, total: number, cause: unknown): void {
  if (skipped === 0 || quarantineReported.has(table)) return;
  quarantineReported.add(table);
  reportHandled(
    cause instanceof Error ? cause : new Error(String(cause)),
    `sync.quarantine.${table}[${skipped}/${total}]`,
  );
}

const SCHEMA = `
-- Wait for a held lock instead of throwing SQLITE_BUSY the instant the file is
-- busy. In a production build there is one JS instance, one connection to this
-- file, and every write goes through Serial, so nothing in-process can contend.
-- The contention this guards against is a second connection left open by the
-- dev runtime: Fast Refresh / Reload builds a fresh SyncEngine and opens the
-- file again without closing the previous instance's handle, and a write racing
-- that orphan surfaced as "NativeStatement.finalizeAsync ... database is locked"
-- on screen. Five seconds is far longer than any real write here takes and lets
-- the loser wait out the lock rather than reject; it also hardens prod against a
-- rare WAL checkpoint overlap. Set FIRST, before the journal-mode change below,
-- so the busy handler is already active if that statement itself meets a lock.
PRAGMA busy_timeout = 5000;
-- Zero freed pages instead of leaving their bytes on disk. Sealed values are
-- still ciphertext, but this stops any legacy plaintext (or a shorter new
-- value's tail) from lingering in the file's free list after a delete/update.
PRAGMA secure_delete = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS mirror_rows (
  table_name TEXT NOT NULL,
  id         TEXT NOT NULL,
  group_id   TEXT NOT NULL,
  seq        INTEGER NOT NULL,
  json       TEXT NOT NULL,
  PRIMARY KEY (table_name, id)
);
CREATE INDEX IF NOT EXISTS mirror_rows_group_idx ON mirror_rows (group_id, table_name);

CREATE TABLE IF NOT EXISTS pending_mutations (
  client_mutation_id TEXT PRIMARY KEY,
  seq                INTEGER NOT NULL,
  json               TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_cursors (
  group_id TEXT PRIMARY KEY,
  seq      INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS drafts (
  key      TEXT PRIMARY KEY,
  json     TEXT NOT NULL,
  saved_at TEXT NOT NULL
);

-- Whose unsent work this file is holding after a session ended without anybody
-- asking (see retention.ts). At most one row, ever: this is a property of the
-- database, not a list.
--
-- Deliberately not sealed, unlike every json column above. It is an account id
-- and a timestamp — no ledger content — and it has to stay readable in exactly
-- the case where the key is the question being asked. It lives in this file
-- rather than the keystore so the stamp and the rows it describes share one
-- fate: a marker that outlived its data, or data that outlived its marker,
-- would be the one state with no safe answer.
CREATE TABLE IF NOT EXISTS e2ee_records (
  group_id TEXT NOT NULL,
  id       TEXT NOT NULL,
  kind     TEXT NOT NULL,
  json     TEXT NOT NULL,
  PRIMARY KEY (group_id, id)
);

CREATE TABLE IF NOT EXISTS e2ee_outbox (
  id         TEXT PRIMARY KEY,
  group_id   TEXT NOT NULL,
  msg_json   TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS e2ee_pending (
  group_id TEXT PRIMARY KEY,
  json     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS e2ee_counters (
  group_id  TEXT NOT NULL,
  device_id TEXT NOT NULL,
  json      TEXT NOT NULL,
  PRIMARY KEY (group_id, device_id)
);

-- The phone-only Personal store (P1, behind a flag): one versioned CRDT record per row,
-- sealed with the e2ee key so sign-out of the mirror never makes it unreadable.
CREATE TABLE IF NOT EXISTS personal_local (
  id   TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS retained_work (
  id          INTEGER PRIMARY KEY CHECK (id = 1),
  owner_id    TEXT NOT NULL,
  retained_at TEXT NOT NULL
);
`;

class SqliteStore implements LocalStore {
  private database: SQLite.SQLiteDatabase | null = null;
  private opening: Promise<SQLite.SQLiteDatabase> | null = null;
  private readonly serial = new Serial();
  /**
   * Queue rows the last read could not open. They are held on disk rather than
   * swept away by the next `writeQueue`: the ciphertext is all that is left of
   * somebody's offline work, and a key restored later (or a bug fixed in a
   * later build) can still open it. Nothing replays them — they are simply not
   * destroyed. See {@link reportQuarantine}.
   */
  private quarantinedQueueIds: readonly string[] = [];

  async ready(): Promise<void> {
    await this.db();
  }

  /** Called at launch, before sign-in is known: the open and the keystore read run side by side, off the serial queue. */
  async warm(): Promise<void> {
    await Promise.all([this.db(), loadKey().then(() => startupMark('keyLoaded'))]).catch(
      () => undefined,
    ); // the first real read retries and reports
  }

  /**
   * The open connection, opening it once if need be.
   *
   * The failure is remembered only for as long as it is in flight. A rejected
   * promise left in `opening` would be handed to every later caller for the
   * life of the process, so one unlucky moment at launch — the previous
   * process still holding the file, a phone busy enough to time out — would
   * turn into an app that has permanently stopped saving anything.
   */
  private async db(): Promise<SQLite.SQLiteDatabase> {
    if (this.database) return this.database;
    this.opening ??= (async () => {
      // Before the open, never after: opening first would create an empty
      // `waves.db` and leave the real one stranded under its old name.
      startupMark('dbOpenStart');
      await migrateLegacyDatabaseFile();
      const database = await SQLite.openDatabaseAsync(DATABASE_NAME);
      startupMark('dbOpened');
      await database.execAsync(SCHEMA);
      await this.migrate(database);
      startupMark('dbReady');
      this.database = database;
      return database;
    })();
    try {
      return await this.opening;
    } catch (error) {
      this.opening = null;
      throw error;
    }
  }

  /**
   * Bring an older mirror up to `SCHEMA_VERSION`, each step once. Guarded by
   * `PRAGMA user_version`: on a fresh install (or after this has run) the
   * version is already current and this is a single cheap read.
   */
  private async migrate(database: SQLite.SQLiteDatabase): Promise<void> {
    const current = await database.getFirstAsync<{ user_version: number }>(`PRAGMA user_version`);
    const from = current?.user_version ?? 0;
    if (from >= SCHEMA_VERSION) return;
    if (from < 1) await this.sealPlaintext(database);
    if (from < 2) {
      // Forget where each group's pull got to, and keep the rows: the screens
      // stay full while the next sync hands every row back with the columns the
      // pull now asks for, and each one overwrites its older copy by id. Only
      // the cursors — nothing unsent (queue, drafts) is touched.
      await database.runAsync(`DELETE FROM sync_cursors WHERE 1 = 1`);
    }
    if (from < 4) {
      // Version 3 stored pending ops as synthetic rows. Their sender was lost,
      // so discard them rather than replaying them under a later sender.
      await database.runAsync(`DELETE FROM e2ee_records WHERE substr(id, 1, 7) = '__meta:'`);
    }
    // `user_version` takes a literal, not a bound parameter.
    // from < 3: nothing to do, SCHEMA created the e2ee tables.
    await database.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  }

  /**
   * Seal any pre-encryption plaintext left by an install that predates
   * at-rest encryption. This must finish before anything reads: `decryptWith`
   * refuses an untagged value as corrupt, so a row this step missed would be
   * dropped rather than read. `db()` runs it before handing out the
   * connection, which is what makes that safe.
   */
  private async sealPlaintext(database: SQLite.SQLiteDatabase): Promise<void> {
    const key = await loadKey();
    // `cols` are selected to rebuild both the primary key (for the UPDATE) and
    // the associated-data binding (see the *Aad helpers). `aad` reproduces the
    // exact string the normal write path uses, so a migrated row opens the same
    // way a freshly written one does.
    const tables: {
      name: string;
      pk: readonly string[];
      cols: readonly string[];
      aad: (row: Record<string, string>) => string;
    }[] = [
      {
        name: 'mirror_rows',
        pk: ['table_name', 'id'],
        cols: ['table_name', 'id', 'group_id', 'seq'],
        aad: (row) => mirrorAad(row.table_name, row.id, row.group_id, Number(row.seq)),
      },
      {
        name: 'pending_mutations',
        pk: ['client_mutation_id'],
        cols: ['client_mutation_id', 'seq'],
        aad: (row) => queueAad(row.client_mutation_id, Number(row.seq)),
      },
      { name: 'drafts', pk: ['key'], cols: ['key'], aad: (row) => draftAad(row.key) },
    ];
    await database.withTransactionAsync(async () => {
      for (const table of tables) {
        const rows = await database.getAllAsync<Record<string, string>>(
          `SELECT ${[...table.cols, 'json'].join(', ')} FROM ${table.name}`,
        );
        for (const row of rows) {
          if (isSealed(row.json)) continue;
          const where = table.pk.map((col) => `${col} = ?`).join(' AND ');
          await database.runAsync(`UPDATE ${table.name} SET json = ? WHERE ${where}`, [
            encryptWith(key, row.json, table.aad(row)),
            ...table.pk.map((col) => row[col] as string),
          ]);
        }
      }
    });
    // Flush the WAL so any plaintext that lived there is truncated away rather
    // than kept alongside the now-sealed main file.
    await database.execAsync(`PRAGMA wal_checkpoint(TRUNCATE)`);
  }

  async putRows(rows: readonly StoredRow[]): Promise<void> {
    if (rows.length === 0) return;
    await this.serial.run(async () => {
      const database = await this.db();
      // Sealed before the transaction opens: v2 sealing is async native work, and the
      // transaction should hold the file only for the inserts.
      const sealed = await sealRows(
        'mirror',
        rows.map((row) => ({
          plain: JSON.stringify(row.row),
          aad: mirrorAad(row.table, row.id, row.groupId, row.seq),
        })),
      );
      // One transaction: a pull is one fact, and half of it landing after a kill
      // would leave the mirror ahead of its own cursor.
      await database.withTransactionAsync(async () => {
        // Compiled once for the whole pull, not once per row: a first sync on a
        // big account is thousands of rows, and `runAsync` prepares, runs and
        // finalises a fresh statement for every one of them.
        const upsert = await database.prepareAsync(
          `INSERT INTO mirror_rows (table_name, id, group_id, seq, json)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT (table_name, id) DO UPDATE SET
             group_id = excluded.group_id, seq = excluded.seq, json = excluded.json`,
        );
        try {
          for (const [i, row] of rows.entries()) {
            await upsert.executeAsync([
              row.table,
              row.id,
              row.groupId,
              row.seq,
              sealed[i] as string,
            ]);
          }
        } finally {
          // A failing finalize must not replace the insert error that got us
          // here; the transaction's rollback is what matters.
          await upsert.finalizeAsync().catch(() => undefined);
        }
      });
    });
  }

  deleteRows(keys: readonly { table: SyncTable; id: string }[]): Promise<void> {
    if (keys.length === 0) return Promise.resolve();
    return this.serial.run(async () => {
      const database = await this.db();
      await database.withTransactionAsync(async () => {
        for (const key of keys)
          await database.runAsync(`DELETE FROM mirror_rows WHERE table_name = ? AND id = ?`, [
            key.table,
            key.id,
          ]);
      });
    });
  }

  readRows(scope?: 'home' | 'deferred'): Promise<StoredRow[]> {
    return this.serial.run(async () => {
      startupMark(scope === 'deferred' ? 'deferredStart' : 'readRowsStart');
      const database = await this.db();
      const rows = await database.getAllAsync<{
        table_name: string;
        id: string;
        group_id: string;
        seq: number;
        json: string;
      }>(
        `SELECT table_name, id, group_id, seq, json FROM mirror_rows` +
          (scope
            ? ` WHERE table_name ${scope === 'home' ? 'NOT IN' : 'IN'} (${DEFERRED_TABLES.map(() => '?').join(',')})`
            : ''),
        scope ? [...DEFERRED_TABLES] : [],
      );
      // Parse in chunks that yield to the event loop between them. This read is
      // the cold-start hydration path (see `hydrateChunk`): a heavy account's
      // whole mirror is decrypted and `JSON.parse`d here before `hydrated` flips,
      // and doing it in one synchronous burst froze the loading skeleton and the
      // first frame. The key is loaded once above; the per-row open is sync.
      // One row that will not open is one row missing from the ledger. Every
      // other row still hydrates. The server only sends changes after a group's
      // cursor, so the row would never come back on its own: drop the cursor of
      // each affected group and the next pull re-fetches it from seq 0.
      let firstFailure: unknown;
      let skipped = 0;
      const damagedGroups = new Set<string>();
      const plains = await openRows(
        'mirror',
        rows.map((row) => ({
          stored: row.json,
          aad: mirrorAad(row.table_name, row.id, row.group_id, row.seq),
        })),
      );
      const opened = await mapYielding(rows, (row, i): StoredRow | null => {
        try {
          const plain = plains[i] as string | Error;
          if (plain instanceof Error) throw plain;
          return {
            table: row.table_name as SyncTable,
            id: row.id,
            groupId: row.group_id,
            seq: row.seq,
            row: JSON.parse(plain) as MirrorRow,
          };
        } catch (error) {
          skipped += 1;
          damagedGroups.add(row.group_id);
          firstFailure ??= error;
          return null;
        }
      });
      // Runs inside this serial task, so `readCursors` (queued after us by the
      // engine's Promise.all) already sees the cursors gone.
      // Best effort: a failed reset must not stop the readable rows hydrating;
      // the group then refetches on the next launch's read instead.
      for (const groupId of damagedGroups) {
        try {
          await database.runAsync(`DELETE FROM sync_cursors WHERE group_id = ?`, [groupId]);
        } catch (error) {
          reportHandled(
            error instanceof Error ? error : new Error(String(error)),
            'sync.quarantine.cursor_reset',
          );
        }
      }
      reportQuarantine('mirror_rows', skipped, rows.length, firstFailure);
      startupMark(scope === 'deferred' ? 'deferredEnd' : 'readRowsEnd', rows.length);
      return opened.filter((row): row is StoredRow => row !== null);
    });
  }

  readCursors(): Promise<Record<string, number>> {
    return this.serial.run(async () => {
      const database = await this.db();
      const rows = await database.getAllAsync<{ group_id: string; seq: number }>(
        `SELECT group_id, seq FROM sync_cursors`,
      );
      return Object.fromEntries(rows.map((row) => [row.group_id, row.seq]));
    });
  }

  writeCursors(cursors: Record<string, number>): Promise<void> {
    return this.serial.run(async () => {
      const database = await this.db();
      await database.withTransactionAsync(async () => {
        // The map is the whole truth, as it is on web; a group absent from it
        // has no cursor.
        await database.runAsync(`DELETE FROM sync_cursors WHERE 1 = 1`);
        for (const [groupId, seq] of Object.entries(cursors)) {
          await database.runAsync(
            `INSERT INTO sync_cursors (group_id, seq) VALUES (?, ?)
             ON CONFLICT (group_id) DO UPDATE SET seq = excluded.seq`,
            [groupId, seq],
          );
        }
      });
    });
  }

  readQueue(): Promise<QueuedMutation[]> {
    return this.serial.run(async () => {
      const database = await this.db();
      const rows = await database.getAllAsync<{
        client_mutation_id: string;
        seq: number;
        json: string;
      }>(`SELECT client_mutation_id, seq, json FROM pending_mutations ORDER BY seq ASC`);
      // The queue is the one table whose rows exist nowhere else — a mutation
      // that has not synced is only here. So a row that will not open is
      // remembered rather than dropped: `writeQueue` keeps its bytes on disk.
      const queue: QueuedMutation[] = [];
      const quarantined: string[] = [];
      let firstFailure: unknown;
      const plains = await openRows(
        'mirror',
        rows.map((row) => ({ stored: row.json, aad: queueAad(row.client_mutation_id, row.seq) })),
      );
      for (const [i, row] of rows.entries()) {
        try {
          const plain = plains[i] as string | Error;
          if (plain instanceof Error) throw plain;
          queue.push(JSON.parse(plain) as QueuedMutation);
        } catch (error) {
          quarantined.push(row.client_mutation_id);
          firstFailure ??= error;
        }
      }
      this.quarantinedQueueIds = quarantined;
      reportQuarantine('pending_mutations', quarantined.length, rows.length, firstFailure);
      return queue;
    });
  }

  /**
   * Empty `pending_mutations` before it is rewritten — except the rows the last
   * read could not open.
   *
   * The queue is persisted by replacement, so a plain `DELETE` here would let a
   * decrypt failure quietly finish what the old whole-DB wipe started: the row
   * vanishes from the in-memory queue on read, and the next write removes it
   * from disk. Holding it back costs one unreadable row's bytes and keeps the
   * only copy of that mutation. `WHERE 1 = 1` for the same reason the server
   * needs it: a bare DELETE is one typo away from deleting everything.
   */
  private async clearQueueRows(database: SQLite.SQLiteDatabase): Promise<void> {
    const held = this.quarantinedQueueIds;
    if (held.length === 0) {
      await database.runAsync(`DELETE FROM pending_mutations WHERE 1 = 1`);
      return;
    }
    await database.runAsync(
      `DELETE FROM pending_mutations WHERE client_mutation_id NOT IN (${held
        .map(() => '?')
        .join(', ')})`,
      [...held],
    );
  }

  private async insertQueued(
    database: SQLite.SQLiteDatabase,
    mutations: readonly QueuedMutation[],
    verb: 'INSERT' | 'INSERT OR REPLACE',
  ): Promise<void> {
    const sealed = await sealRows(
      'mirror',
      mutations.map((m) => ({
        plain: JSON.stringify(m),
        aad: queueAad(m.clientMutationId, m.seq),
      })),
    );
    // Compiled once for the whole queue, as `putRows` does.
    const insert = await database.prepareAsync(
      `${verb} INTO pending_mutations (client_mutation_id, seq, json) VALUES (?, ?, ?)`,
    );
    try {
      for (const [i, mutation] of mutations.entries()) {
        await insert.executeAsync([mutation.clientMutationId, mutation.seq, sealed[i] as string]);
      }
    } finally {
      // A failing finalize must not replace the insert error; the rollback is what matters.
      await insert.finalizeAsync().catch(() => undefined);
    }
  }

  writeQueue(queue: readonly QueuedMutation[]): Promise<void> {
    return this.serial.run(async () => {
      const database = await this.db();
      await database.withTransactionAsync(async () => {
        await this.clearQueueRows(database);
        await this.insertQueued(database, queue, 'INSERT');
      });
    });
  }

  /** A plain enqueue: one row at the end (highest seq, which `readQueue` orders by). Folds and reorders use `writeQueue`. */
  appendQueue(mutation: QueuedMutation): Promise<void> {
    return this.serial.run(async () => {
      const database = await this.db();
      await this.insertQueued(database, [mutation], 'INSERT OR REPLACE');
    });
  }

  readDraft<T>(key: string): Promise<T | null> {
    return this.serial.run(async () => {
      const database = await this.db();
      const row = await database.getFirstAsync<{ json: string }>(
        `SELECT json FROM drafts WHERE key = ?`,
        [key],
      );
      if (!row) return null;
      try {
        return JSON.parse(await openRow('mirror', row.json, draftAad(key))) as T;
      } catch (error) {
        // A draft is a convenience — an unreadable one is a form that opens
        // blank, which is exactly what it would do if it had never been saved.
        reportQuarantine('drafts', 1, 1, error);
        return null;
      }
    });
  }

  writeDraft(key: string, value: unknown): Promise<void> {
    return this.serial.run(async () => {
      const database = await this.db();
      const sealed = await sealRow('mirror', JSON.stringify(value), draftAad(key));
      await database.runAsync(
        `INSERT INTO drafts (key, json, saved_at) VALUES (?, ?, ?)
         ON CONFLICT (key) DO UPDATE SET json = excluded.json, saved_at = excluded.saved_at`,
        [key, sealed, new Date().toISOString()],
      );
    });
  }

  clearDraft(key: string): Promise<void> {
    return this.serial.run(async () => {
      const database = await this.db();
      await database.runAsync(`DELETE FROM drafts WHERE key = ?`, [key]);
    });
  }

  listDrafts(): Promise<{ key: string; value: unknown; savedAt: string }[]> {
    return this.serial.run(async () => {
      const database = await this.db();
      const rows = await database.getAllAsync<{ key: string; json: string; saved_at: string }>(
        `SELECT key, json, saved_at FROM drafts ORDER BY saved_at DESC`,
      );
      const drafts: { key: string; value: unknown; savedAt: string }[] = [];
      let firstFailure: unknown;
      let skipped = 0;
      for (const row of rows) {
        try {
          drafts.push({
            key: row.key,
            value: JSON.parse(await openRow('mirror', row.json, draftAad(row.key))) as unknown,
            savedAt: row.saved_at,
          });
        } catch (error) {
          skipped += 1;
          firstFailure ??= error;
        }
      }
      reportQuarantine('drafts', skipped, rows.length, firstFailure);
      return drafts;
    });
  }

  forgetGroup(groupId: string, queue: readonly QueuedMutation[]): Promise<void> {
    return this.serial.run(async () => {
      const database = await this.db();
      const sealed = await sealRows(
        'mirror',
        queue.map((m) => ({ plain: JSON.stringify(m), aad: queueAad(m.clientMutationId, m.seq) })),
      );
      // All three in one transaction: the mirror rows, the cursor and the queue
      // are one fact — "this group is gone" — so a kill between them must not
      // leave the queue replaying against rows that no longer exist.
      await database.withTransactionAsync(async () => {
        await database.runAsync(`DELETE FROM mirror_rows WHERE group_id = ?`, [groupId]);
        await database.runAsync(`DELETE FROM sync_cursors WHERE group_id = ?`, [groupId]);
        await this.clearQueueRows(database);
        for (const [i, mutation] of queue.entries()) {
          await database.runAsync(
            `INSERT INTO pending_mutations (client_mutation_id, seq, json) VALUES (?, ?, ?)`,
            [mutation.clientMutationId, mutation.seq, sealed[i] as string],
          );
        }
      });
    });
  }

  reset(): Promise<void> {
    return this.serial.run(async () => {
      const database = await this.db();
      // The sign-out wipe is one fact — "this account's local data is gone" —
      // and it is a privacy promise, so it runs in a transaction like
      // `forgetGroup`. As a multi-statement `execAsync` (its previous form) a
      // process kill between the four DELETEs left a partial wipe, and the next
      // account on a shared phone could inherit the previous user's rows or
      // drafts. All four now commit together or not at all.
      await database.withTransactionAsync(async () => {
        await database.runAsync(`DELETE FROM mirror_rows WHERE 1 = 1`);
        // Unconditional, unlike `clearQueueRows`: quarantined rows are held
        // against a lost key, not against the account being signed out. Sign-out
        // is a privacy promise, and an unreadable row is still this person's
        // data sitting on a phone somebody else is about to use.
        await database.runAsync(`DELETE FROM pending_mutations WHERE 1 = 1`);
        await database.runAsync(`DELETE FROM sync_cursors WHERE 1 = 1`);
        await database.runAsync(`DELETE FROM drafts WHERE 1 = 1`);
        // Any claim on this file goes with the thing it was claiming. A stamp
        // left behind would point at a queue that no longer exists, and the
        // next account's sign-in would spend a check on nothing.
        await database.runAsync(`DELETE FROM retained_work WHERE 1 = 1`);
      });
      this.quarantinedQueueIds = [];
      // Crypto-erase: with the rows gone, drop the key too. Any ciphertext still
      // physically present in the WAL or free pages is now unrecoverable, and the
      // next account on this device mints a fresh key rather than inheriting this
      // one. `secure_delete` handled the bytes; this handles the key.
      await destroyKey();
    });
  }

  /**
   * The other ending: a session that stopped without anybody asking.
   *
   * Note what is *not* here. No `DELETE FROM pending_mutations`, no
   * `DELETE FROM drafts`, and no `destroyKey` — those three lines are the
   * difference between this and `reset`, and each of them would destroy
   * something no other copy of exists. What does go is the mirror and the
   * cursors: the server holds that ledger and will hand it back on the next
   * sign-in, so keeping it on a phone nobody is signed into is cost without
   * benefit.
   *
   * One transaction, for the same reason `reset` is one: the stamp is what
   * makes the surviving queue attributable, and a queue on disk with no stamp
   * beside it is data nobody may adopt. Written together or not at all.
   */
  retainUnsent(ownerId: string, retainedAt: string): Promise<void> {
    return this.serial.run(async () => {
      const database = await this.db();
      await database.withTransactionAsync(async () => {
        await database.runAsync(`DELETE FROM mirror_rows WHERE 1 = 1`);
        await database.runAsync(`DELETE FROM sync_cursors WHERE 1 = 1`);
        await database.runAsync(
          `INSERT INTO retained_work (id, owner_id, retained_at) VALUES (1, ?, ?)
           ON CONFLICT (id) DO UPDATE SET
             owner_id = excluded.owner_id, retained_at = excluded.retained_at`,
          [ownerId, retainedAt],
        );
      });
    });
  }

  writeE2eeRecords(
    rows: readonly E2eeRecordRow[],
    outbox: readonly E2eeOutboxRow[] = [],
    counters: readonly E2eeCounterRow[] = [],
    pending: readonly (readonly [string, readonly e2ee.PendingOp[]])[] = [],
  ): Promise<void> {
    if (rows.length === 0 && outbox.length === 0 && counters.length === 0 && pending.length === 0)
      return Promise.resolve();
    return this.serial.run(async () => {
      const database = await this.db();
      // Everything is sealed before the transaction opens (v2 sealing is async native work).
      const sealedCounters = await this.sealCounters(counters);
      const sealedRows = await sealRows(
        'e2ee',
        rows.map((row) => ({
          plain: e2ee.encodeJson(row.state),
          aad: e2eeRecordAad(row.groupId, row.id),
        })),
      );
      const sealedOutbox = await sealRows(
        'e2ee',
        outbox.map((item) => ({
          plain: e2ee.encodeJson(item.msg),
          aad: e2eeOutboxAad(item.id, item.groupId),
        })),
      );
      const sealedPending = await sealRows(
        'e2ee',
        pending.map(([groupId, operations]) => ({
          plain: e2ee.encodeJson(operations),
          aad: e2eePendingAad(groupId),
        })),
      );
      await database.withTransactionAsync(async () => {
        await this.putCounters(database, counters, sealedCounters);
        for (const [i, row] of rows.entries())
          await database.runAsync(
            `INSERT INTO e2ee_records (group_id, id, kind, json) VALUES (?, ?, ?, ?)
             ON CONFLICT (group_id, id) DO UPDATE SET kind = excluded.kind, json = excluded.json`,
            [row.groupId, row.id, row.kind, sealedRows[i] as string],
          );
        for (const [i, item] of outbox.entries())
          await database.runAsync(
            `INSERT INTO e2ee_outbox (id, group_id, msg_json, created_at) VALUES (?, ?, ?, ?)
             ON CONFLICT (id) DO NOTHING`,
            [item.id, item.groupId, sealedOutbox[i] as string, item.createdAt],
          );
        for (const [i, [groupId, operations]] of pending.entries()) {
          const old = await database.getFirstAsync<{ json: string }>(
            `SELECT json FROM e2ee_pending WHERE group_id = ?`,
            [groupId],
          );
          if (old) {
            try {
              await openRow('e2ee', old.json, e2eePendingAad(groupId));
            } catch {
              await database.runAsync(
                `INSERT OR IGNORE INTO e2ee_pending (group_id, json) VALUES (?, ?)`,
                [`${CORRUPT_PENDING}${groupId}`, old.json],
              );
            }
          }
          if (operations.length === 0) {
            await database.runAsync(`DELETE FROM e2ee_pending WHERE group_id = ?`, [groupId]);
          } else {
            await database.runAsync(
              `INSERT INTO e2ee_pending (group_id, json) VALUES (?, ?)
               ON CONFLICT (group_id) DO UPDATE SET json = excluded.json`,
              [groupId, sealedPending[i] as string],
            );
          }
        }
      });
    });
  }

  private sealCounters(counters: readonly E2eeCounterRow[]): Promise<string[]> {
    return sealRows(
      'e2ee',
      counters.map((c) => ({
        plain: e2ee.encodeJson({ max: c.max, seen: c.seen }),
        aad: e2eeCounterAad(c.groupId, c.deviceId),
      })),
    );
  }

  private async putCounters(
    database: SQLite.SQLiteDatabase,
    counters: readonly E2eeCounterRow[],
    sealed: readonly string[],
  ): Promise<void> {
    for (const [i, c] of counters.entries())
      await database.runAsync(
        `INSERT INTO e2ee_counters (group_id, device_id, json) VALUES (?, ?, ?)
         ON CONFLICT (group_id, device_id) DO UPDATE SET json = excluded.json`,
        [c.groupId, c.deviceId, sealed[i] as string],
      );
  }

  writeE2eeCounters(rows: readonly E2eeCounterRow[]): Promise<void> {
    if (rows.length === 0) return Promise.resolve();
    return this.serial.run(async () => {
      const database = await this.db();
      const sealed = await this.sealCounters(rows);
      await database.withTransactionAsync(() => this.putCounters(database, rows, sealed));
    });
  }

  readE2eeCounters(): Promise<E2eeCounterRow[]> {
    return this.serial.run(async () => {
      const database = await this.db();
      const rows = await database.getAllAsync<{
        group_id: string;
        device_id: string;
        json: string;
      }>(`SELECT group_id, device_id, json FROM e2ee_counters`);
      const out: E2eeCounterRow[] = [];
      const plains = await openRows(
        'e2ee',
        rows.map((r) => ({ stored: r.json, aad: e2eeCounterAad(r.group_id, r.device_id) })),
      );
      for (const [i, r] of rows.entries()) {
        try {
          const plain = plains[i] as string | Error;
          if (plain instanceof Error) throw plain;
          const v = e2ee.decodeJson(plain) as { max: number; seen: number[] };
          out.push({ groupId: r.group_id, deviceId: r.device_id, max: v.max, seen: v.seen });
        } catch {
          // Unreadable counter state fails closed: nothing from that sender is accepted.
          out.push({
            groupId: r.group_id,
            deviceId: r.device_id,
            max: Number.MAX_SAFE_INTEGER,
            seen: [],
          });
        }
      }
      return out;
    });
  }

  /** A group left: drop its rows and unsent messages and write `rows` (re-tagged, own AAD). */
  replaceE2eeGroup(groupId: string, rows: readonly E2eeRecordRow[]): Promise<void> {
    return this.serial.run(async () => {
      const database = await this.db();
      const sealed = await sealRows(
        'e2ee',
        rows.map((row) => ({
          plain: e2ee.encodeJson(row.state),
          aad: e2eeRecordAad(row.groupId, row.id),
        })),
      );
      await database.withTransactionAsync(async () => {
        await database.runAsync(`DELETE FROM e2ee_records WHERE group_id = ?`, [groupId]);
        await database.runAsync(`DELETE FROM e2ee_outbox WHERE group_id = ?`, [groupId]);
        await database.runAsync(`DELETE FROM e2ee_pending WHERE group_id = ?`, [groupId]);
        for (const [i, row] of rows.entries())
          await database.runAsync(
            `INSERT INTO e2ee_records (group_id, id, kind, json) VALUES (?, ?, ?, ?)
             ON CONFLICT (group_id, id) DO UPDATE SET kind = excluded.kind, json = excluded.json`,
            [row.groupId, row.id, row.kind, sealed[i] as string],
          );
      });
    });
  }

  readE2eeRecords(): Promise<E2eeRecordRow[]> {
    return this.serial.run(async () => {
      const database = await this.db();
      const rows = await database.getAllAsync<{
        group_id: string;
        id: string;
        kind: string;
        json: string;
      }>(`SELECT group_id, id, kind, json FROM e2ee_records`);
      const out: E2eeRecordRow[] = [];
      let skipped = 0;
      let firstFailure: unknown;
      const plains = await openRows(
        'e2ee',
        rows.map((row) => ({ stored: row.json, aad: e2eeRecordAad(row.group_id, row.id) })),
      );
      for (const [i, row] of rows.entries()) {
        try {
          const plain = plains[i] as string | Error;
          if (plain instanceof Error) throw plain;
          out.push({
            groupId: row.group_id,
            id: row.id,
            kind: row.kind,
            state: e2ee.decodeJson(plain) as e2ee.RecordState,
          });
        } catch (error) {
          skipped += 1;
          firstFailure ??= error;
        }
      }
      reportQuarantine('e2ee_records', skipped, rows.length, firstFailure);
      return out;
    });
  }

  readE2eeOutbox(): Promise<E2eeOutboxRow[]> {
    return this.serial.run(async () => {
      const database = await this.db();
      const rows = await database.getAllAsync<{
        id: string;
        group_id: string;
        msg_json: string;
        created_at: string;
      }>(`SELECT id, group_id, msg_json, created_at FROM e2ee_outbox ORDER BY created_at ASC`);
      const out: E2eeOutboxRow[] = [];
      let skipped = 0;
      let firstFailure: unknown;
      const plains = await openRows(
        'e2ee',
        rows.map((row) => ({ stored: row.msg_json, aad: e2eeOutboxAad(row.id, row.group_id) })),
      );
      for (const [i, row] of rows.entries()) {
        try {
          const plain = plains[i] as string | Error;
          if (plain instanceof Error) throw plain;
          out.push({
            id: row.id,
            groupId: row.group_id,
            msg: e2ee.decodeJson(plain),
            createdAt: row.created_at,
          });
        } catch (error) {
          skipped += 1;
          firstFailure ??= error;
        }
      }
      reportQuarantine('e2ee_outbox', skipped, rows.length, firstFailure);
      return out;
    });
  }

  readE2eePending(): Promise<[string, e2ee.PendingOp[]][]> {
    return this.serial.run(async () => {
      const database = await this.db();
      const rows = await database.getAllAsync<{ group_id: string; json: string }>(
        `SELECT group_id, json FROM e2ee_pending`,
      );
      const out: [string, e2ee.PendingOp[]][] = [];
      let skipped = 0;
      for (const row of rows) {
        if (row.group_id.startsWith(CORRUPT_PENDING)) continue; // kept aside by writeE2eePending
        try {
          const value = e2ee.decodeJson(
            await openRow('e2ee', row.json, e2eePendingAad(row.group_id)),
          );
          if (Array.isArray(value)) out.push([row.group_id, value as e2ee.PendingOp[]]);
        } catch {
          skipped += 1;
        }
      }
      // Fixed text only: the real error could quote decrypted record content.
      reportQuarantine('e2ee_pending', skipped, rows.length, new Error('E2EE_DECODE_FAILED'));
      return out;
    });
  }

  writeE2eePending(groupId: string, pending: readonly e2ee.PendingOp[]): Promise<void> {
    return this.serial.run(async () => {
      const database = await this.db();
      const sealed =
        pending.length === 0
          ? ''
          : await sealRow('e2ee', e2ee.encodeJson(pending), e2eePendingAad(groupId));
      // An unreadable row is set aside, not overwritten, so its operations are not silently lost.
      const old = await database.getFirstAsync<{ json: string }>(
        `SELECT json FROM e2ee_pending WHERE group_id = ?`,
        [groupId],
      );
      if (old) {
        try {
          await openRow('e2ee', old.json, e2eePendingAad(groupId));
        } catch {
          await database.runAsync(
            `INSERT OR IGNORE INTO e2ee_pending (group_id, json) VALUES (?, ?)`,
            [`${CORRUPT_PENDING}${groupId}`, old.json],
          );
        }
      }
      if (pending.length === 0) {
        await database.runAsync(`DELETE FROM e2ee_pending WHERE group_id = ?`, [groupId]);
        return;
      }
      await database.runAsync(
        `INSERT INTO e2ee_pending (group_id, json) VALUES (?, ?)
         ON CONFLICT (group_id) DO UPDATE SET json = excluded.json`,
        [groupId, sealed],
      );
    });
  }

  deleteE2eeOutbox(ids: readonly string[]): Promise<void> {
    if (ids.length === 0) return Promise.resolve();
    return this.serial.run(async () => {
      const database = await this.db();
      await database.withTransactionAsync(async () => {
        for (const id of ids) await database.runAsync(`DELETE FROM e2ee_outbox WHERE id = ?`, [id]);
      });
    });
  }

  updateE2eeOutbox(row: E2eeOutboxRow): Promise<void> {
    return this.serial.run(async () => {
      const database = await this.db();
      const sealed = await sealRow(
        'e2ee',
        e2ee.encodeJson(row.msg),
        e2eeOutboxAad(row.id, row.groupId),
      );
      await database.runAsync(`UPDATE e2ee_outbox SET msg_json = ? WHERE id = ?`, [sealed, row.id]);
    });
  }

  readPersonalLocal(): Promise<PersonalLocalRow[]> {
    return this.serial.run(async () => {
      const database = await this.db();
      const rows = await database.getAllAsync<{ id: string; kind: string; json: string }>(
        `SELECT id, kind, json FROM personal_local`,
      );
      const plains = await openRows(
        'e2ee',
        rows.map((row) => ({ stored: row.json, aad: personalLocalAad(row.id) })),
      );
      const out: PersonalLocalRow[] = [];
      let skipped = 0;
      rows.forEach((row, i) => {
        const plain = plains[i];
        try {
          if (typeof plain !== 'string') throw plain;
          out.push({ id: row.id, kind: row.kind, state: e2ee.decodeJson(plain) });
        } catch {
          skipped += 1;
        }
      });
      // A fixed cause: the real error can quote decrypted field text.
      reportQuarantine('personal_local', skipped, rows.length, skipped ? 'unreadable' : undefined);
      return out;
    });
  }

  writePersonalLocal(rows: readonly PersonalLocalRow[]): Promise<void> {
    if (rows.length === 0) return Promise.resolve();
    return this.serial.run(async () => {
      const database = await this.db();
      const sealed = await sealRows(
        'e2ee',
        rows.map((row) => ({ plain: e2ee.encodeJson(row.state), aad: personalLocalAad(row.id) })),
      );
      await database.withTransactionAsync(async () => {
        for (const [i, row] of rows.entries())
          await database.runAsync(
            `INSERT INTO personal_local (id, kind, json) VALUES (?, ?, ?)
             ON CONFLICT (id) DO UPDATE SET kind = excluded.kind, json = excluded.json`,
            [row.id, row.kind, sealed[i] as string],
          );
      });
    });
  }

  clearPersonalLocal(): Promise<void> {
    return this.serial.run(async () => {
      const database = await this.db();
      await database.runAsync(`DELETE FROM personal_local WHERE 1 = 1`);
    });
  }

  /** Sign-out only. TODO(slice 5): the "back up first" prompt runs before this. */
  wipeE2ee(): Promise<void> {
    return this.serial.run(async () => {
      const database = await this.db();
      await database.withTransactionAsync(async () => {
        await database.runAsync(`DELETE FROM e2ee_records WHERE 1 = 1`);
        await database.runAsync(`DELETE FROM e2ee_outbox WHERE 1 = 1`);
        await database.runAsync(`DELETE FROM e2ee_pending WHERE 1 = 1`);
        await database.runAsync(`DELETE FROM e2ee_counters WHERE 1 = 1`);
        await database.runAsync(`DELETE FROM personal_local WHERE 1 = 1`);
      });
      await destroyE2eeKey();
    });
  }

  /**
   * Re-seal every v1 value as v2, in the background. Only does anything once `WRITE_V2` is on
   * and the native AES self-test passed. Resumable and idempotent by construction: the state
   * is the data (a row is either `v1:` or `v2:`), each chunk is one transaction, and a row
   * changed by the app between our read and our write is left alone (compare-and-swap on the
   * old ciphertext). A value that will not open is skipped, never rewritten.
   */
  async migrateSealing(
    options: { chunk?: number; pause?: () => Promise<void>; force?: boolean } = {},
  ): Promise<void> {
    if (!(WRITE_V2 || options.force) || !(await v2Available())) return;
    const chunk = options.chunk ?? 100;
    const pause = options.pause ?? (() => new Promise<void>((resolve) => setTimeout(resolve, 50)));
    const targets: {
      name: string;
      scope: 'mirror' | 'e2ee';
      col: string;
      pk: readonly string[];
      aad: (row: Record<string, string>) => string;
    }[] = [
      {
        name: 'mirror_rows',
        scope: 'mirror',
        col: 'json',
        pk: ['table_name', 'id'],
        aad: (r) =>
          mirrorAad(r.table_name as string, r.id as string, r.group_id as string, Number(r.seq)),
      },
      {
        name: 'pending_mutations',
        scope: 'mirror',
        col: 'json',
        pk: ['client_mutation_id'],
        aad: (r) => queueAad(r.client_mutation_id as string, Number(r.seq)),
      },
      {
        name: 'drafts',
        scope: 'mirror',
        col: 'json',
        pk: ['key'],
        aad: (r) => draftAad(r.key as string),
      },
      {
        name: 'e2ee_records',
        scope: 'e2ee',
        col: 'json',
        pk: ['group_id', 'id'],
        aad: (r) => e2eeRecordAad(r.group_id as string, r.id as string),
      },
      {
        name: 'e2ee_outbox',
        scope: 'e2ee',
        col: 'msg_json',
        pk: ['id'],
        aad: (r) => e2eeOutboxAad(r.id as string, r.group_id as string),
      },
      {
        name: 'e2ee_pending',
        scope: 'e2ee',
        col: 'json',
        pk: ['group_id'],
        aad: (r) => e2eePendingAad(r.group_id as string),
      },
      {
        name: 'e2ee_counters',
        scope: 'e2ee',
        col: 'json',
        pk: ['group_id', 'device_id'],
        aad: (r) => e2eeCounterAad(r.group_id as string, r.device_id as string),
      },
    ];
    for (const t of targets) {
      let after = 0; // rowid cursor: rows that fail to open are passed over, not retried forever
      for (;;) {
        const done = await this.serial.run(async () => {
          const database = await this.db();
          const rows = await database.getAllAsync<Record<string, string | number>>(
            `SELECT rowid AS _rid, * FROM ${t.name} WHERE ${t.col} LIKE 'v1:%' AND rowid > ? ORDER BY rowid LIMIT ?`,
            [after, chunk],
          );
          if (rows.length === 0) return true;
          after = Number(rows[rows.length - 1]?._rid);
          const strs = rows as unknown as Record<string, string>[];
          const aads = strs.map((r) => t.aad(r));
          const opened = await openRows(
            t.scope,
            strs.map((r, i) => ({ stored: r[t.col] as string, aad: aads[i] })),
          );
          const todo = strs.map((r, i) => i).filter((i) => typeof opened[i] === 'string');
          const sealed = await sealRows(
            t.scope,
            todo.map((i) => ({ plain: opened[i] as string, aad: aads[i] })),
            true,
          );
          await database.withTransactionAsync(async () => {
            for (const [n, i] of todo.entries()) {
              const r = strs[i] as Record<string, string>;
              await database.runAsync(
                `UPDATE ${t.name} SET ${t.col} = ? WHERE ${t.pk.map((c) => `${c} = ?`).join(' AND ')} AND ${t.col} = ?`,
                [sealed[n] as string, ...t.pk.map((c) => r[c] as string), r[t.col] as string],
              );
            }
          });
          return false;
        });
        if (done) break;
        await pause();
      }
    }
  }

  readRetained(): Promise<RetainedWork | null> {
    return this.serial.run(async () => {
      const database = await this.db();
      const row = await database.getFirstAsync<{ owner_id: string; retained_at: string }>(
        `SELECT owner_id, retained_at FROM retained_work WHERE id = 1`,
      );
      return row ? { ownerId: row.owner_id, retainedAt: row.retained_at } : null;
    });
  }

  clearRetained(): Promise<void> {
    return this.serial.run(async () => {
      const database = await this.db();
      await database.runAsync(`DELETE FROM retained_work WHERE 1 = 1`);
    });
  }
}

export function createLocalStore(): LocalStore {
  return new SqliteStore();
}
