/**
 * The sync loop (ADR-005 / TDR §4).
 *
 * Everything the user does becomes a mutation in a durable queue and an
 * immediate change on screen. This engine is what eventually reconciles the two
 * with the server — on reconnect, on foreground, and on a timer while the app
 * is open.
 *
 * The rules about *what* to send and *how* to fold the answer back in live in
 * @waves/core, where they are property-tested without a device. What lives here
 * is the part that genuinely needs a phone: persistence, connectivity, timers
 * and the network call itself.
 */

import { announceGroupsRemoved } from '@/lib/groupRemoved';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Network from 'expo-network';
import {
  applyOutcomes,
  companyAccessWidened,
  companyEntryFromRefusedExpense,
  companyError,
  dialingCodeForCountry,
  discard as discardMutation,
  emptyMirror,
  enqueue as enqueueMutation,
  isTransientRefusal,
  markFailed,
  MutationKind,
  nextBatch,
  normalisePhoneInRegion,
  reconcile,
  rejectedMutations,
  purgeCompanyInvisible,
  retryNow,
  SyncTable,
  type MirrorRow,
  type MirrorState,
  SYNC_CAPS,
  type MutationEnvelope,
  type QueuedMutation,
  type SyncChange,
  type SyncRejectionCode,
} from '@waves/core';

import { reportHandled } from '@/lib/observability';
import { startupMark } from '@/lib/startupMarks';
import { whenScreenReady } from '@/lib/launchReady';
import { backend } from '@/lib/backend';
import { endSessionIfRevoked, isAuthRejection } from '@/lib/sessionLost';
import { loadSyncNetworkPreference, networkAllows, SyncNetworkPreference } from '@/lib/syncNetwork';

import type { RetainedWork } from './retention';
import { createLocalStore, type LocalStore, type StoredRow } from './store';

/** How long attendance taps wait to be sent together. */
export const ATTENDANCE_FLUSH_DELAY_MS = 800;

export enum SyncStatus {
  Idle = 'idle',
  Syncing = 'syncing',
  Offline = 'offline',
  /** Online, but the connection is not one the user allows sync over. */
  Metered = 'metered',
  Error = 'error',
}

export interface RejectedMutation {
  clientMutationId: string;
  kind: string;
  groupId: string;
  code: SyncRejectionCode | string;
  message: string;
}

export interface SyncState {
  status: SyncStatus;
  hydrated: boolean;
  /** The deferred tables (see `deferredTables.ts`) are in the mirror too. `hydrated` alone is enough for Home. */
  deferredLoaded: boolean;
  mirror: MirrorState;
  queue: QueuedMutation[];
  /** Mutations the server refused. They need a person, not another retry. */
  rejected: RejectedMutation[];
  lastSyncedAt: string | null;
  lastError: string | null;
  /** Company groups this session cannot read or write until two-step is verified. */
  twoStepRequired: string[];
  /** First-sync progress: set only while the server is still handing over groups. */
  catchUp: CatchUp | null;
}

export interface CatchUp {
  total: number;
  loaded: number;
}

/**
 * How far a first sync has got. Non-null only while the server says more is
 * coming and some of the groups this person is in are not in the mirror yet.
 */
export function catchUpProgress(
  mirror: MirrorState,
  memberOf: readonly string[] | undefined,
  hasMore: boolean | undefined,
): CatchUp | null {
  // One entry per visible member row, so a group appears once per co-member.
  const groups = [...new Set(memberOf)];
  if (!hasMore || !groups.length) return null;
  const have = mirror.tables[SyncTable.Groups] ?? {};
  const loaded = groups.filter((id) => id in have).length;
  return loaded < groups.length ? { total: groups.length, loaded } : null;
}

interface SyncResponseBody {
  outcomes: {
    clientMutationId: string;
    status: 'applied' | 'duplicate' | 'rejected';
    code?: string;
    message?: string;
    /** What an applied write answered: ids the server left off the split because they had left. */
    result?: { droppedMemberIds?: string[] } | null;
  }[];
  changes: SyncChange[];
  cursors: Record<string, number>;
  serverTime: string;
  /** The server truncated at least one table's page; more rows are waiting.
   *  Absent on older servers, so treated as false. */
  hasMore?: boolean;
  /** The groups the caller is still an active member of. Absent on older
   *  servers, which means nothing can be concluded from it. */
  memberOf?: string[];
  /** Company groups gated until this session verifies two-step. Kept, never dropped or purged. */
  twoStepRequired?: string[];
  /** Company groups where the caller is a manager: the members they may still read. A
   *  phone drops cached detail for anyone else. Absent on older servers (nothing is dropped). */
  companyVisible?: Record<string, string[]>;
  /** Company groups: birthday-row, event and client ids the caller can still read (RLS hides revoked rows silently). */
  calendarVisible?: Record<
    string,
    { dates: string[]; events: string[]; clients?: string[]; tickets?: string[]; files?: string[] }
  >;
}

/**
 * While the app is open and online, catch anything Realtime missed. Realtime
 * delivers group changes live, so this is only a safety net: 5 minutes keeps
 * request volume (and the free-tier logs/egress) low. Coming back to the app
 * still flushes at once (AppState listener).
 */
/** The caps this phone's rows were last pulled under (see `capsToRecord`). */
const CAPS_SEEN_KEY = 'waves.sync.caps';
const CAPS_NOW = SYNC_CAPS.join(',');

const POLL_INTERVAL_MS = 5 * 60_000;

/** A sync request that has connected but is never answered would otherwise hang
 * the flush in `Syncing` forever — and because `this.flushing` dedupes, every
 * later flush (including the 30s poll) would queue behind that dead one. Cap the
 * round trip so a silent server surfaces as an ordinary Error the UI can move
 * past, rather than an endless spinner. */
const SYNC_TIMEOUT_MS = 20_000;

/**
 * Reject if `promise` has not settled within `ms`. The timer is cleared the
 * moment it settles, so a healthy request pays nothing; a hung one rejects and
 * lands in the flush's existing catch. The underlying request is left to error
 * out on its own — its result is ignored either way.
 */
function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

/** Shallow-equal two cursor maps: same keys, same values. */
function sameCursors(a: Record<string, number>, b: Record<string, number>): boolean {
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  for (const key of keys) if (a[key] !== b[key]) return false;
  return true;
}

/** Same queue contents in the same order — by item identity, which
 * `applyOutcomes` preserves when it drops nothing. */
function sameQueue(a: readonly QueuedMutation[], b: readonly QueuedMutation[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return false;
  return true;
}

/** Same refusals, same order, same wording. */
function sameRejections(a: readonly RejectedMutation[], b: readonly RejectedMutation[]): boolean {
  if (a.length !== b.length) return false;
  return a.every(
    (item, i) =>
      item.clientMutationId === b[i]?.clientMutationId &&
      item.kind === b[i]?.kind &&
      item.groupId === b[i]?.groupId &&
      item.code === b[i]?.code &&
      item.message === b[i]?.message,
  );
}

/**
 * The refusals the queue is holding, as the UI wants to read them.
 *
 * A projection, not a second store. The list used to be accumulated separately
 * from the queue, which meant the two could disagree about what had been
 * refused; now the queue is the single fact and this is a view of it.
 */
function describeRejections(queue: readonly QueuedMutation[]): RejectedMutation[] {
  return rejectedMutations(queue).map((item) => ({
    clientMutationId: item.clientMutationId,
    kind: item.kind,
    groupId: item.groupId,
    code: item.rejection?.code ?? 'VALIDATION_FAILED',
    message: item.rejection?.message ?? 'The server refused this change',
  }));
}

/**
 * A group that exists only on this phone: its `group.create` is still in the
 * queue (waiting, retrying or refused) and the server has never sent its row.
 *
 * Such a group is drawn from the queue overlay alone, so the server knows
 * nothing about it: it cannot be deleted there, and the caller is not its admin
 * there yet. Screens use this to say "still syncing" instead of passing on the
 * server's answer for a group it has never seen.
 */
export function isUnsyncedGroup(
  mirror: MirrorState,
  queue: readonly QueuedMutation[],
  groupId: string,
): boolean {
  if (!groupId) return false;
  // A server row means the create landed, whatever is still queued behind it.
  if (mirror.tables[SyncTable.Groups]?.[groupId]) return false;
  return queue.some((item) => item.kind === MutationKind.GroupCreate && item.groupId === groupId);
}

/** How long a quietly retried refusal (a rate limit) waits before the next send. */
const QUIET_RETRY_MS = 30_000;

export class SyncEngine {
  private store: LocalStore = createLocalStore();

  /** The one store (one connection, one lock), for the couple space's tables. */
  get localStore(): LocalStore {
    return this.store;
  }
  private state: SyncState = {
    status: SyncStatus.Idle,
    hydrated: false,
    deferredLoaded: false,
    mirror: emptyMirror(),
    queue: [],
    rejected: [],
    lastSyncedAt: null,
    lastError: null,
    twoStepRequired: [],
    catchUp: null,
  };

  private listeners = new Set<(state: SyncState) => void>();
  private leftOutListeners = new Set<() => void>();
  private flushing: Promise<void> | null = null;
  // A flush asked for while one is in flight: one follow-up, run once it settles, shared by every such ask.
  private followUp: Promise<void> | null = null;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  /** `start()` was called and `stop()` has not been since: a session wants the poll. */
  private polling = false;
  /** Refused as "somebody else changed it" and already sent once more after a fresh pull. */
  private staleRetried = new Set<string>();
  /** The app is in the background: the poll is held until it comes back. */
  private paused = false;

  /**
   * What is known to be on disk right now, by reference. `persist` compares the
   * cursors and queue it is about to write against these and skips a write that
   * would put back exactly what is already there — the common answer to the 30s
   * poll. Only a write that succeeded records its value, and anything that
   * rewrites the disk some other way (a reset, a leave, a retain) forgets them,
   * so a skip can never hide a change that did not land.
   */
  private persistedCursors: Record<string, number> | null = null;
  private persistedQueue: readonly QueuedMutation[] | null = null;

  subscribe(listener: (state: SyncState) => void): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  /** Told when the server left someone who had left the group off a bill this phone just sent. */
  onLeftOut(listener: () => void): () => void {
    this.leftOutListeners.add(listener);
    return () => this.leftOutListeners.delete(listener);
  }

  getState(): SyncState {
    return this.state;
  }

  private set(patch: Partial<SyncState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener(this.state);
  }

  /**
   * Rebuild the mirror from disk. Until this finishes the app has no local
   * data, which is why the UI waits on `hydrated` rather than rendering an
   * empty ledger that would look exactly like a group with no expenses.
   */
  hydrate(): Promise<void> {
    // Single-flight: a second caller during a read must wait for that read, not
    // start another whose older result would later overwrite what was enqueued.
    // Cleared on completion, so a deliberate hydrate after a wipe re-reads.
    return (this.hydrating ??= this.readDisk().finally(() => {
      this.hydrating = null;
    }));
  }

  private hydrating: Promise<void> | null = null;
  /** The caps on record for this phone differ from this build's: the first pull starts from nothing, then records them. */
  private capsToRecord = false;

  /** `hydrate`, plus the deferred tables: for code that dedupes against the whole mirror. */
  async hydrateFully(): Promise<void> {
    if (!this.state.hydrated) await this.hydrate();
    await this.loadingDeferred;
  }

  /** Start opening the store and loading its key now; `hydrate` then finds both done. Fire and forget. */
  warmUp(): void {
    void this.store.warm?.();
    this.firstScreen = whenScreenReady();
  }

  /** Set at launch by `warmUp`: the first read waits for the first screen to paint. */
  private firstScreen: Promise<void> | null = null;

  private async readDisk(): Promise<void> {
    // The read decrypts every row on the JS thread; started at launch it held the first screen
    // (and the stored Home snapshot) back by ~1 s on a slow phone. Every hydrate path waits here.
    if (this.firstScreen) await this.firstScreen;
    startupMark('readDiskStart');
    await this.store.ready();
    const epoch = ++this.hydrateEpoch;
    const [rows, cursors, queue] = await Promise.all([
      this.store.readRows('home'),
      this.store.readCursors(),
      this.store.readQueue(),
    ]);

    startupMark('readDiskEnd');
    const tables = emptyMirror().tables as Record<SyncTable, Record<string, MirrorRow>>;
    for (const row of rows) {
      tables[row.table] ??= {};
      tables[row.table][row.id] = row.row;
    }

    // A refusal is part of the queue on disk now, so it survives a restart —
    // and so must the list the UI reads from it, or the group would be back on
    // screen with nothing explaining why it is not syncing.
    // Rows pulled while this phone declared other caps may be in a shape for those caps (the server sends an
    // older build a projection of newer rows). When the caps differ, or were never recorded, pull everything
    // again: the rows are merged by id, so nothing is lost and the right shape replaces the old.
    this.capsToRecord = (await AsyncStorage.getItem(CAPS_SEEN_KEY).catch(() => null)) !== CAPS_NOW;
    this.persistedCursors = cursors;
    this.persistedQueue = queue;
    this.set({
      hydrated: true,
      deferredLoaded: false,
      mirror: { cursors: this.capsToRecord ? {} : cursors, tables },
      queue,
      rejected: describeRejections(queue),
    });
    startupMark('hydrated');
    // The big tables Home never reads load right behind, without holding
    // `hydrated`. Anything that rewrites the mirror (a pull, a forget) waits on it.
    this.loadingDeferred = this.loadDeferred(epoch).finally(() => {
      this.loadingDeferred = null;
      // Idle-time, chunked, resumable: re-seals older-format values once the write format allows it.
      setTimeout(() => {
        void this.store
          .migrateSealing?.()
          .catch((error: unknown) => reportHandled(error, 'sync.migrateSealing'));
      }, 3000);
    });
  }

  /** Bumped by every hydrate and every in-memory reset, so a stale deferred read is dropped. */
  private hydrateEpoch = 0;
  private loadingDeferred: Promise<void> | null = null;

  private async loadDeferred(epoch: number): Promise<void> {
    let rows: StoredRow[] = [];
    try {
      rows = await this.store.readRows('deferred');
    } catch (error) {
      // Shown as loaded rather than loading forever; the next pull refills what is missing.
      reportHandled(error, 'sync.hydrateDeferred');
    }
    if (epoch !== this.hydrateEpoch) return;
    const tables = { ...this.state.mirror.tables } as Record<SyncTable, Record<string, MirrorRow>>;
    // Each table is copied once, not once per row: a copy per row is quadratic, and the activity
    // log alone is thousands of rows on a busy account (seconds of frozen JS after every launch).
    const copied = new Set<SyncTable>();
    for (const row of rows) {
      if (!copied.has(row.table)) {
        tables[row.table] = { ...tables[row.table] };
        copied.add(row.table);
      }
      // Never overwrites: a row already in memory came from a newer write.
      tables[row.table][row.id] ??= row.row;
    }
    this.set({ deferredLoaded: true, mirror: { ...this.state.mirror, tables } });
  }

  /** Begin the 30s poll for a signed-in session (held while backgrounded). */
  start(): void {
    this.polling = true;
    this.arm();
  }

  /** End the poll for good — sign-out, or the session effect tearing down. */
  stop(): void {
    this.polling = false;
    this.disarm();
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = null;
  }

  /**
   * The app went to the background. A poll there pulls a ledger nobody is
   * looking at, wakes the radio every 30s and costs battery; whatever changes
   * meanwhile is pulled by the flush that runs on coming back.
   */
  pause(): void {
    this.paused = true;
    this.disarm();
  }

  /**
   * Back in the foreground: re-arm the poll, if a session had started it. The
   * immediate catch-up flush is the caller's (the AppState listener already
   * sends one on 'active', and did before there was a pause).
   */
  resume(): void {
    this.paused = false;
    this.arm();
  }

  /** Whether the poll timer is currently armed. For tests and diagnostics. */
  isPolling(): boolean {
    return this.timer !== null;
  }

  private arm(): void {
    if (!this.polling || this.paused) return;
    this.timer ??= setInterval(() => void this.flush(), POLL_INTERVAL_MS);
  }

  private disarm(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Set by the couple space (e2ee/runtime): runs before a forgotten group's rows go. */
  beforeGroupDropped: ((groupId: string, name: string) => Promise<void>) | null = null;

  /** Sign-out: nothing of the previous account may survive on the device. */
  async clear(): Promise<void> {
    await this.settleFlush();
    await this.beforeE2eeWipe?.();
    await this.store.reset();
    // The "back up your rentals first?" prompt is in SignOutSheet, before this runs. The couple
    // space is wiped with the rest of the account, as it must not outlive it.
    await this.store.wipeE2ee();
    this.forgetInMemory();
  }

  /** E2EE runtime installs this so mailbox work drains before sign-out deletion. */
  beforeE2eeWipe: (() => Promise<void>) | null = null;

  /**
   * A session lost rather than left (`retention.ts`): keep the unsent work.
   *
   * In memory this looks exactly like `clear` — the tree is about to render a
   * signed-out app, and a queue count or a ledger belonging to an account that
   * is no longer signed in must not be on screen. On disk it is the opposite:
   * the queue, the drafts and the key stay, stamped with `ownerId`, and the
   * next `hydrate` by that same account reads them straight back.
   */
  async retainUnsent(ownerId: string): Promise<void> {
    await this.settleFlush();
    await this.store.retainUnsent(ownerId, new Date().toISOString());
    this.forgetInMemory();
  }

  /**
   * Let an in-flight flush land before the disk is rewritten underneath it.
   *
   * The same wait `forgetGroup` takes, for the same reason and one more. A
   * flush's `reconcile` and `putRows` run *after* its network await, so a pull
   * that was already on the wire can write ledger rows back moments after a
   * wipe decided they should be gone — signed-out data, readable on disk,
   * arriving by a door the wipe had already locked. It also hydrates when the
   * engine is cold, which would restore the very queue that was just cleared.
   *
   * `flushing` never rejects (see `flush`), and is capped by the flush's own
   * timeout, so this cannot hang a sign-out indefinitely.
   */
  private async settleFlush(): Promise<void> {
    await this.flushing;
    await this.loadingDeferred;
  }

  /** Whose unsent work, if any, this device is holding for a lost session. */
  retainedWork(): Promise<RetainedWork | null> {
    return this.store.readRetained();
  }

  /** The owner came back: the queue is an ordinary queue again. */
  adoptRetained(): Promise<void> {
    return this.store.clearRetained();
  }

  /** Drop everything this engine holds in memory. Says nothing about disk. */
  private forgetInMemory(): void {
    this.hydrateEpoch += 1;
    this.persistedCursors = null;
    this.persistedQueue = null;
    this.set({
      mirror: emptyMirror(),
      deferredLoaded: true,
      queue: [],
      rejected: [],
      status: SyncStatus.Idle,
      lastError: null,
      lastSyncedAt: null,
      twoStepRequired: [],
      catchUp: null,
    });
  }

  /**
   * Leaving a group (ADR-006): forget it locally, at once.
   *
   * Leaving flips `left_at`, and `is_group_member` gates the group's RLS — so
   * the moment you leave, a pull can no longer see the group and can never send
   * the "it is gone" that a soft-delete would. Nothing else would ever drop it
   * from the mirror, and `materialiseGroups` keys off `archived_at`, not your
   * membership, so a left group would sit on the dashboard forever. Leaving is
   * the one change the client applies itself: drop the group's rows, its cursor
   * and any of its still-unsent edits, in memory and on disk together.
   *
   * A flush already in flight was started before the leave and may carry this
   * group's rows in its response; its `reconcile` runs against `this.state`
   * *after* the network await, so purging first would let that late response
   * re-add the group we just removed. Wait for it to land before removing, and
   * because the leave has already committed server-side, any flush that starts
   * afterwards can no longer see the group (RLS) and cannot bring it back.
   */
  async forgetGroup(groupId: string): Promise<void> {
    await this.flushing;
    await this.loadingDeferred;
    await this.dropGroup(groupId);
  }

  /**
   * Whether a group exists only on this phone (see `isUnsyncedGroup`), asked
   * after any flush on the wire has landed: it may be carrying the create.
   */
  async isGroupUnsynced(groupId: string): Promise<boolean> {
    await this.flushing;
    await this.loadingDeferred;
    if (!this.state.hydrated) await this.hydrate();
    return isUnsyncedGroup(this.state.mirror, this.state.queue, groupId);
  }

  /**
   * Delete a group that never reached the server (see `isUnsyncedGroup`).
   *
   * The server has nothing to delete, so its answer would be "no such group".
   * What the person means is "make it go away", and the only copy is the queue:
   * drop the queued create and everything queued for the group (each through
   * `discard`, so a draft waiting on one of its expenses goes back to the
   * inbox), then the group's rows. Resolves false, touching nothing, when the
   * server has the group after all; the caller then deletes it there.
   *
   * Waits for a flush on the wire first: it may be carrying the create, and its
   * answer decides which kind of delete this is.
   */
  async forgetUnsyncedGroup(groupId: string): Promise<boolean> {
    if (!(await this.isGroupUnsynced(groupId))) return false;
    const queue = this.state.queue
      .filter((item) => item.groupId === groupId)
      .reduce((rest, item) => discardMutation(rest, item.clientMutationId), this.state.queue);
    // Out of the live queue before any await, so a flush starting now cannot send the create.
    this.set({ queue, rejected: describeRejections(queue) });
    await this.dropGroup(groupId);
    this.set({ rejected: describeRejections(this.state.queue) });
    return true;
  }

  /** Flush before a membership change and report whether that group's queue drained. */
  async flushGroup(groupId: string): Promise<boolean> {
    await this.flush({ groupIds: [groupId] });
    return !this.state.queue.some((item) => item.groupId === groupId);
  }

  /** `forgetGroup` without the wait, for a flush that is itself the one in flight. */
  private async dropGroup(groupId: string): Promise<void> {
    // The couple space re-tags this group's shared rentals as a read-only copy on this phone.
    const name = this.state.mirror.tables[SyncTable.Groups]?.[groupId]?.name;
    await this.beforeGroupDropped?.(groupId, typeof name === 'string' ? name : '');
    const tables = {} as Record<SyncTable, Record<string, MirrorRow>>;
    for (const table of Object.keys(this.state.mirror.tables) as SyncTable[]) {
      const kept: Record<string, MirrorRow> = {};
      for (const [id, row] of Object.entries(this.state.mirror.tables[table])) {
        // The groups row is the group itself (keyed by its id); every other
        // table's rows carry the group they belong to.
        const belongs = table === SyncTable.Groups ? id === groupId : row.group_id === groupId;
        if (!belongs) kept[id] = row;
      }
      tables[table] = kept;
    }
    const cursors = { ...this.state.mirror.cursors };
    delete cursors[groupId];
    const queue = this.state.queue.filter((mutation) => mutation.groupId !== groupId);

    this.set({ mirror: { tables, cursors }, queue });
    // Forgotten before the write, not after: if it fails, the next persist must
    // not assume the disk already matches.
    this.persistedCursors = null;
    this.persistedQueue = null;
    // One durable step: the group's rows, its cursor and its unsent edits go
    // together, so a crash cannot leave the queue replaying against a group the
    // mirror has forgotten.
    await this.store.forgetGroup(groupId, queue);
  }

  /**
   * Queue a mutation and show its effect immediately. The write is persisted
   * before this resolves, so a force-kill on the next line still syncs it.
   */
  async enqueue(envelope: MutationEnvelope): Promise<void> {
    // A suspended company is read-only: the screens hide their add/edit actions, and this is the net under
    // them so a write that the server would refuse is never sent (nor queued to show as a phantom row).
    if (envelope.kind.startsWith('company')) {
      const groups = this.state.mirror.tables[SyncTable.Groups] as
        Record<string, MirrorRow> | undefined;
      if ((groups?.[envelope.groupId] as { suspended_at?: unknown } | undefined)?.suspended_at)
        return;
    }
    // Before hydration the in-memory queue is empty, so writing it would replace
    // what an earlier launch left on disk (a kill mid-push, offline work).
    if (!this.state.hydrated) await this.hydrate();
    const before = this.state.queue;
    const queue = enqueueMutation(before, envelope);
    this.set({ queue });
    // Plain append (nothing folded, replaced or reordered): one row, not the whole queue again.
    const last = queue[queue.length - 1];
    const appended =
      this.store.appendQueue !== undefined &&
      before === this.persistedQueue &&
      queue.length === before.length + 1 &&
      before.every((item, i) => queue[i] === item);
    if (appended) {
      this.persistedQueue = null;
      await this.store.appendQueue!(last);
      this.persistedQueue = queue;
    } else await this.writeQueue(queue);
    if (envelope.kind === MutationKind.CompanyAttendanceSet) this.flushSoon();
    else void this.flush();
  }

  /** Attendance is marked in quick runs of taps: send the run as one request, not one per tap. */
  private flushSoon(): void {
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      void this.flush();
    }, ATTENDANCE_FLUSH_DELAY_MS);
  }

  async retry(clientMutationId: string): Promise<void> {
    // `retryNow` clears the refusal as well as the backoff — a marked mutation
    // is never picked up by `nextBatch`, so resetting only the attempts would
    // leave it exactly as stuck.
    const queue = retryNow(this.state.queue, clientMutationId);
    this.set({
      queue,
      rejected: describeRejections(queue),
    });
    await this.writeQueue(queue);
    void this.flush();
  }

  /**
   * Give up on a refused change — and on whatever it made.
   *
   * This is the only path that removes it, and it is deliberately a person's
   * decision: dropping a rejected `group.create` takes the group off the phone,
   * because the queue overlay is the only place that group has ever existed.
   *
   * The rule that decides what "whatever it made" means lives in the queue
   * itself (`discard` in @waves/core), where it can be tested — abandoning an
   * expense also abandons the `capture.assign` that was waiting to close a draft
   * against it, so the draft comes back into the inbox rather than being closed
   * against an expense nobody will ever write.
   */
  async discard(clientMutationId: string): Promise<void> {
    const queue = discardMutation(this.state.queue, clientMutationId);
    this.set({
      queue,
      rejected: describeRejections(queue),
    });
    await this.writeQueue(queue);
    // What was discarded was blocking its group — a refused or dead-lettered
    // mutation holds back everything queued behind it, since those depend on
    // it. Removing it makes them sendable, so send them, rather than leaving
    // them to wait out the 30s poll for no reason. `retry` already does this.
    void this.flush();
  }

  /** Push the queue and pull whatever changed. Safe to call at any time. */
  flush(options: { groupIds?: string[] } = {}): Promise<void> {
    // One in flight at a time: two concurrent flushes would send the same batch
    // twice. Harmless thanks to idempotency, but it wastes a round trip and
    // makes the outcome bookkeeping race.
    // Without the follow-up, what was queued mid-flight would wait out the 30s poll.
    if (this.flushing)
      return (this.followUp ??= this.flushing.then(() => {
        this.followUp = null;
        return this.flush(options);
      }));
    this.flushing = this.runFlush(options)
      .catch((error: unknown) => {
        // Hydration and disk failures arrive here. Flush is fired and forgotten
        // from four places — a timer, foreground, reconnect and every enqueue —
        // so a rejection has nobody waiting on it and lands on the screen as an
        // uncaught promise rejection instead. The banner is where this belongs.
        const message = error instanceof Error ? error.message : String(error);
        reportHandled(error, 'sync.flush');
        this.set({ status: SyncStatus.Error, lastError: message });
      })
      .finally(() => {
        this.flushing = null;
      });
    return this.flushing;
  }

  private async runFlush(options: { groupIds?: string[] }): Promise<void> {
    if (!this.state.hydrated) await this.hydrate();
    // A pull merges into, and persists from, the whole mirror: never against half of it.
    await this.loadingDeferred;

    const connected = await isConnected();
    if (!connected) {
      this.set({ status: SyncStatus.Offline });
      return;
    }

    // Online, but maybe not over a connection the user has agreed to spend.
    // The default is to sync on any connection; only if someone has chosen
    // Wi‑Fi-only does a phone on mobile data hold its queue until Wi‑Fi returns
    // — and the change is already safe on disk either way.
    if (!(await networkAllowed())) {
      this.set({ status: SyncStatus.Metered });
      return;
    }

    const now = Date.now();
    const batch = nextBatch(this.state.queue, { now });
    const cursors = { ...this.state.mirror.cursors };
    for (const groupId of options.groupIds ?? []) cursors[groupId] ??= 0;

    // An empty mirror with nothing queued is not "nothing to do" — it is exactly
    // the first run that has to ask. Signing in on a new phone, or into an
    // account whose groups were created on another device, leaves the mirror
    // empty, and the only place the group ids live is the server: the `sync`
    // function reads the caller's own memberships and hands them back whatever
    // the cursors say (see its `group_members` query). Skipping the call here
    // meant those groups never arrived and home stayed empty until a deep link
    // happened to name one. The `!online` case already returned above, so the
    // one round trip this costs a brand-new guest is against their own empty
    // ledger, once, and tells them the truth either way.
    //
    // Only announce "syncing" when there is something the user actually queued
    // to push. The 30s poll also runs this round trip to pull the mirror when
    // nothing is queued, and flipping to Syncing for that made the header glyph
    // blink and spin every interval for a routine background fetch nobody asked
    // to watch. A silent pull leaves the status where it was (Idle).
    if (batch.length > 0) this.set({ status: SyncStatus.Syncing });

    try {
      const { data, error } = await withTimeout(
        backend.functions.invoke('sync', {
          body: {
            deviceId: 'mobile',
            caps: SYNC_CAPS,
            mutations: batch.map((item) => ({
              clientMutationId: item.clientMutationId,
              kind: item.kind,
              groupId: item.groupId,
              clientCreatedAt: item.clientCreatedAt,
              // Heal a bare "add member" phone right before it is (re)sent: read
              // it in the group's own region, so an old build's queued number —
              // or anything that slipped past entry normalisation — syncs
              // instead of being refused. The stored payload is left as-is; a
              // healthy send removes it from the queue anyway, and a failed one
              // is healed again next round.
              payload: this.healGhostPhonePayload(item.kind, item.groupId, item.payload),
            })),
            cursors,
          },
        }),
        SYNC_TIMEOUT_MS,
        'sync',
      );
      if (error) {
        const detail = new Error(await describeFunctionError(error));
        if (isAuthRejection(error) || isAuthRejection(detail)) await endSessionIfRevoked();
        throw detail;
      }

      const response = data as SyncResponseBody;
      const gated = response.twoStepRequired ?? [];
      const outcomes = response.outcomes ?? [];
      // Only a fresh write (a replay answers 'duplicate') is news.
      if (outcomes.some((o) => o.status === 'applied' && o.result?.droppedMemberIds?.length)) {
        for (const listener of this.leftOutListeners) listener();
      }

      // The queue this flush folds its answer into. `enqueue` does not wait for
      // a flush, so the live queue can move on past it (see the replay below).
      const base = this.state.queue;
      const folded = applyOutcomes(
        base,
        outcomes.map((outcome) =>
          outcome.status === 'rejected'
            ? {
                clientMutationId: outcome.clientMutationId,
                status: 'rejected' as const,
                code: (outcome.code ?? 'VALIDATION_FAILED') as SyncRejectionCode,
                message: outcome.message ?? 'The server refused this change',
              }
            : { clientMutationId: outcome.clientMutationId, status: outcome.status },
        ),
      );

      // Auto-heal a refused "add member" whose only fault was a bare, uncoded
      // phone: re-queue it with the number read in the group's region rather
      // than surfacing a banner the user has to act on. Anything we cannot heal
      // — no region, a genuinely invalid number, or a rejection for some other
      // reason — falls through to `rejected` and is shown as a friendly line.
      const requeue: MutationEnvelope[] = [];
      // A rejection now stays in the queue (queue.ts rule 3), so a healed one has
      // to be taken out of it explicitly — otherwise the fixed copy would be
      // queued *behind* the marked original, which blocks its own group forever.
      const healedIds = new Set<string>();
      // Refusals nobody should ever see: a transient one (rate limit, a lost
      // race) is retried after a backoff, and an expense a company group
      // refuses becomes its author's company expense. Both keep the data.
      const retryQuietly = new Set<string>();
      const converted: MutationEnvelope[] = [];
      for (const entry of folded.rejected) {
        if (isTransientRefusal(entry.code)) {
          retryQuietly.add(entry.mutation.clientMutationId);
          continue;
        }
        // The company left us (removed): a change for it can never succeed, and
        // would block the company's removal from this phone. Drop it quietly.
        const info = companyError(entry.code);
        if (
          info?.fix === 'drop' &&
          response.memberOf &&
          !response.memberOf.includes(entry.mutation.groupId)
        ) {
          healedIds.add(entry.mutation.clientMutationId);
          continue;
        }
        // Somebody else changed it: this flush already pulled their change, so send once more.
        if (info?.fix === 'refetch' && !this.staleRetried.has(entry.mutation.clientMutationId)) {
          this.staleRetried.add(entry.mutation.clientMutationId);
          retryQuietly.add(entry.mutation.clientMutationId);
          continue;
        }
        const company =
          (entry.code as string) === 'COMPANY_GROUP'
            ? companyEntryFromRefusedExpense(
                entry.mutation,
                this.groupCurrency(entry.mutation.groupId),
              )
            : null;
        if (company) {
          converted.push(company);
          healedIds.add(entry.mutation.clientMutationId);
          continue;
        }
        const healed = this.healRejectedGhostPhone(entry);
        if (healed) {
          requeue.push(healed);
          healedIds.add(entry.mutation.clientMutationId);
        }
      }

      const changes = response.changes ?? [];
      const merged = reconcile(this.state.mirror, changes);
      // The server's cursors are authoritative: they also advance past rows
      // this client is not allowed to see, which stops the cursor stalling. They may also sit
      // BELOW a seq just applied (a capped table pins the group); keeping the higher one would skip its overflow.
      const nextCursors = { ...merged.state.cursors, ...(response.cursors ?? {}) };
      // Promoted in a company, or given a teammate: rows from before the change were never sent
      // (the cursor passed them while they were unreadable). Pull that company again from the start.
      const viewer = await signedInProfileId();
      const widened = viewer ? companyAccessWidened(this.state.mirror, merged.applied, viewer) : [];
      for (const groupId of widened) nextCursors[groupId] = 0;

      // Hold the old references when this flush folded in nothing.
      //
      // The background poll (POLL_INTERVAL_MS) runs this round trip on a loop, and the
      // common answer is "nothing new": no rows to apply and the cursors already
      // where they are. reconcile still allocates a fresh tables/cursors object
      // and applyOutcomes a fresh queue array, so assigning them would hand the
      // mounted screens a new `mirror`/`queue` identity every interval — and
      // every useMemo keyed on [mirror, queue, …] (the home summary, people
      // balances, the group ledger) would recompute for a background fetch that
      // changed nothing: periodic jank nobody asked to watch. When nothing was
      // applied, keep the existing references so referential equality holds and
      // those memos stay put. When changes did land — or the cursors or queue
      // actually moved — this is exactly the old path: a new mirror, the folded
      // queue.
      const appliedChanges = merged.applied;
      const mirrorChanged = appliedChanges.length > 0;
      const cursorsChanged = !sameCursors(this.state.mirror.cursors, nextCursors);
      const mirror: MirrorState =
        !mirrorChanged && !cursorsChanged
          ? this.state.mirror
          : { cursors: nextCursors, tables: merged.state.tables };
      // Dropping a healed original goes through `discard`, so anything that only
      // waited on it (a capture's assign) does not outlive it.
      let foldedQueue =
        healedIds.size === 0
          ? folded.queue
          : [...healedIds].reduce((q, id) => discardMutation(q, id), folded.queue);
      // The converted entry joins the same queue that drops its original, so one
      // disk write holds both and a crash cannot lose the expense in between.
      for (const envelope of converted) foldedQueue = enqueueMutation(foldedQueue, envelope);
      if (retryQuietly.size > 0) {
        foldedQueue = foldedQueue.map((item) =>
          retryQuietly.has(item.clientMutationId)
            ? {
                ...item,
                rejection: null,
                nextAttemptAt: now + QUIET_RETRY_MS,
              }
            : item,
        );
      }
      let queue = sameQueue(base, foldedQueue) ? base : foldedQueue;
      // Derived from the queue rather than accumulated alongside it, so the list
      // the UI shows and the mutations actually held can never drift apart. When
      // it says the same as the list already on screen, that list is kept, so a
      // quiet poll does not hand every reader of `rejected` a new array.
      const described = describeRejections(queue);
      let rejected = sameRejections(this.state.rejected, described)
        ? this.state.rejected
        : described;
      const madeProgress = mirrorChanged || cursorsChanged;

      await this.persist(appliedChanges, mirror, queue);
      if (this.capsToRecord) {
        this.capsToRecord = false;
        await AsyncStorage.setItem(CAPS_SEEN_KEY, CAPS_NOW).catch(() => undefined);
      }

      // A mutation enqueued while the disk write above was out changed the live
      // queue after `queue` was folded from it. Setting `queue` as it stands
      // would drop that expense from memory and, at the next write, from disk.
      // Replay whatever arrived onto the folded queue. Nothing is awaited between
      // reading `this.state.queue` and the `set` below: a mutation enqueued in
      // that gap would be overwritten. The replayed queue is written after.
      const live = this.state.queue;
      let replayed = false;
      if (live !== base) {
        const arrived = live.filter((item) => !base.includes(item));
        if (arrived.length > 0) {
          for (const item of arrived) queue = enqueueMutation(queue, item);
          const redescribed = describeRejections(queue);
          rejected = sameRejections(rejected, redescribed) ? rejected : redescribed;
          replayed = true;
        }
      }

      this.set({
        status: SyncStatus.Idle,
        mirror,
        queue,
        rejected,
        lastSyncedAt: response.serverTime ?? new Date().toISOString(),
        lastError: null,
        twoStepRequired: sameIds(this.state.twoStepRequired, gated)
          ? this.state.twoStepRequired
          : gated,
        catchUp: catchUpProgress(mirror, response.memberOf, response.hasMore),
      });
      if (replayed) await this.writeQueue(queue);

      // An employee moved to another manager: the server already stopped sending their
      // rows, so this phone drops what it downloaded (entries, photos, split wages, sites)
      // from memory and from disk. Fail safe: a missing list drops nothing.
      if (response.companyVisible || response.calendarVisible) {
        // A gated company reads as empty to RLS: its cached data must stay.
        // A task the viewer only helps on is assigned to someone they cannot see: it must stay.
        const viewer = await signedInProfileId();
        const purged = purgeCompanyInvisible(
          this.state.mirror,
          withoutGroups(response.companyVisible ?? {}, gated),
          response.calendarVisible && withoutGroups(response.calendarVisible, gated),
          viewer,
        );
        if (purged.removed.length > 0) {
          // Disk first: if it fails the rows stay in memory too, so the next sync finds them again
          // instead of leaving a copy on disk that a restart would bring back.
          const wiped = await this.store
            .deleteRows(purged.removed)
            .then(() => true)
            .catch((purgeError: unknown) => {
              reportHandled(purgeError, 'sync.purgeCompany');
              return false;
            });
          if (wiped) this.set({ mirror: purged.state });
        }
      }

      // Removed by an admin: the server no longer lists the group as one of
      // ours, and RLS means no pull will ever say so. Drop it here the way
      // leaving does — unless something for it is still queued, which is a
      // group made offline that the server has not seen yet.
      // The list is a snapshot, so the awaited drops cannot change it; the live
      // queue is re-read before each one, so a mutation enqueued meanwhile
      // keeps its group.
      const dropped = groupsNoLongerMine(
        this.state.mirror,
        this.state.queue,
        response.memberOf,
        gated,
      );
      const removed: { id: string; name: string | null }[] = [];
      for (const groupId of dropped) {
        const name = this.state.mirror.tables[SyncTable.Groups]?.[groupId]?.name;
        removed.push({ id: groupId, name: typeof name === 'string' ? name : null });
        await this.dropGroup(groupId);
      }
      announceGroupsRemoved(removed);

      // The server capped a table at MAX_ROWS_PER_TABLE and left the cursor
      // below its high-water; the rest is still on the server. Drain it now
      // rather than waiting out the 30s poll, so a large backlog (a fresh device
      // joining a big group) catches up in a burst instead of a page every half
      // minute. Scheduled after this flush settles, since flush() is single-
      // in-flight; guarded by the cursor moving, so it cannot spin forever.
      if ((response.hasMore && madeProgress) || widened.length > 0) {
        setTimeout(() => void this.flush(), 0);
      }

      // Persist and send the healed re-queues. enqueue writes each to disk (so a
      // force-kill still keeps the correction) and its own flush is deduped
      // behind this in-flight one; a fresh flush once this settles pushes the
      // corrected member now rather than waiting out the 30s poll.
      if (converted.length > 0) setTimeout(() => void this.flush(), 0);
      if (requeue.length > 0) {
        for (const envelope of requeue) await this.enqueue(envelope);
        setTimeout(() => void this.flush(), 0);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const queue = markFailed(this.state.queue, batch, message, now);
      this.set({ status: SyncStatus.Error, queue, lastError: message });
      // Writing down *why* the sync failed must not itself become a louder
      // failure that replaces the reason. The attempt counts are already in
      // memory and the next flush writes them again.
      await this.writeQueue(queue).catch((writeError: unknown) => {
        reportHandled(writeError, 'sync.markFailed');
      });
    }
  }

  // ─────────────────────────────────────────────── phone healing ──
  // A bare local number ("9535621101") has no country code, and the server
  // refuses it by design (a silent +91 would misroute an invite to a stranger).
  // Rather than let that surface as a raw banner, the number is read in the
  // group's own region — the same WhatsApp-style default every messaging app on
  // the phone already uses. There is no blind default: with the group carrying
  // no country the healers do nothing and the refusal becomes a friendly ask.
  //
  // The region is deliberately the *group's* country and nothing else: it keeps
  // this module free of any import that reaches react-native (its `deviceCountry`
  // lives behind expo-localization + RN's I18nManager, which cannot be parsed by
  // the pure vitest suite that imports this engine). The device/account fallback
  // stays where it belongs — the entry-point normalisers in the RN components,
  // which import react-native legitimately — so nothing here drags it in.

  /** The currency the group keeps its books in, or null if the group is unknown. */
  private groupCurrency(groupId: string): string | null {
    const groups = this.state.mirror.tables[SyncTable.Groups] as
      Record<string, MirrorRow> | undefined;
    const currency = (groups?.[groupId] as { default_currency?: unknown } | undefined)
      ?.default_currency;
    return typeof currency === 'string' ? currency : null;
  }

  /** The dialing code to read this group's bare numbers in, or null. */
  private regionDialCodeForGroup(groupId: string): string | null {
    const groups = this.state.mirror.tables[SyncTable.Groups] as
      Record<string, MirrorRow> | undefined;
    const group = groups?.[groupId] as { country_code?: unknown } | undefined;
    const groupCountry = typeof group?.country_code === 'string' ? group.country_code : null;
    return dialingCodeForCountry(groupCountry);
  }

  /**
   * The outbound payload for a mutation, with a bare "add member" phone read in
   * the group's region. Anything else is returned untouched. Best-effort: an
   * uncodeable or invalid number is left exactly as it was for the server to
   * answer, so this can never throw inside the flush.
   */
  private healGhostPhonePayload(kind: MutationKind, groupId: string, payload: unknown): unknown {
    if (kind !== MutationKind.MemberAddGhost) return payload;
    if (typeof payload !== 'object' || payload === null) return payload;
    const record = payload as Record<string, unknown>;
    const phone = typeof record.phone === 'string' ? record.phone : null;
    if (!phone || phone.trim().startsWith('+')) return payload;
    try {
      const healed = normalisePhoneInRegion(phone, this.regionDialCodeForGroup(groupId));
      return healed === phone ? payload : { ...record, phone: healed };
    } catch {
      return payload;
    }
  }

  /**
   * A corrected envelope for a refused "add member" whose number only lacked a
   * country code, or null when it cannot (or need not) be healed — a different
   * kind, a different refusal, no region, an already-coded or invalid number.
   *
   * The new client mutation id is derived from the rejected one (`…:healed`)
   * rather than freshly minted: the server never accepted the original, so this
   * is genuinely a new attempt (a different id, not a duplicate), while staying
   * deterministic and free of any UUID source that would reach react-native. The
   * `memberId` in the payload is carried through unchanged, so the healed add
   * still lands on the same member the caller chose.
   */
  private healRejectedGhostPhone(entry: {
    mutation: QueuedMutation;
    code: SyncRejectionCode | string;
    message: string;
  }): MutationEnvelope | null {
    if (entry.mutation.kind !== MutationKind.MemberAddGhost) return null;
    if (!/PHONE_NEEDS_COUNTRY_CODE|PHONE_NOT_VALID/.test(`${entry.code} ${entry.message}`)) {
      return null;
    }
    const payload = entry.mutation.payload as Record<string, unknown>;
    const phone = typeof payload.phone === 'string' ? payload.phone : null;
    if (!phone) return null;
    let healed: string;
    try {
      healed = normalisePhoneInRegion(phone, this.regionDialCodeForGroup(entry.mutation.groupId));
    } catch {
      return null;
    }
    // No change means the number already had a code (or none we can add) — do
    // not re-queue it, or a still-refused number would loop forever.
    if (healed === phone) return null;
    return {
      clientMutationId: `${entry.mutation.clientMutationId}:healed`,
      kind: MutationKind.MemberAddGhost,
      groupId: entry.mutation.groupId,
      clientCreatedAt: new Date().toISOString(),
      payload: { ...payload, phone: healed },
    };
  }

  private async persist(
    changes: readonly SyncChange[],
    mirror: MirrorState,
    queue: readonly QueuedMutation[],
  ): Promise<void> {
    // Keyed by `table:id` so a big first sync is linear. A Map keeps first-insertion
    // order, so a row that reappears is deleted and re-set to land last, as the old
    // splice + push did.
    const rowsByKey = new Map<string, StoredRow>();
    const goneByKey = new Map<string, { table: SyncTable; id: string }>();
    for (const change of changes) {
      const id = typeof change.row.id === 'string' ? change.row.id : null;
      if (!id) continue;
      // `changes` is in seq order, so the last word per row wins: a delete leaves disk like memory.
      const key = `${change.table}:${id}`;
      rowsByKey.delete(key);
      if (change.deleted === true) {
        goneByKey.delete(key);
        goneByKey.set(key, { table: change.table, id });
        continue;
      }
      goneByKey.delete(key);
      rowsByKey.set(key, {
        table: change.table,
        id,
        groupId: change.groupId,
        seq: change.seq,
        row: change.row,
      });
    }
    const rows = [...rowsByKey.values()];
    const gone = [...goneByKey.values()];
    if (gone.length > 0) await this.store.deleteRows(gone);
    await this.store.putRows(rows);
    // A quiet poll folds in nothing and keeps the same cursors and queue by
    // reference (see runFlush); rewriting them would be a DELETE plus an INSERT
    // per group and per queued mutation, re-encrypted, every 30 seconds.
    if (mirror.cursors !== this.persistedCursors) {
      this.persistedCursors = null;
      await this.store.writeCursors(mirror.cursors);
      this.persistedCursors = mirror.cursors;
    }
    await this.writeQueue(queue);
  }

  /** Write the queue unless this exact queue is what the disk already holds. */
  private async writeQueue(queue: readonly QueuedMutation[]): Promise<void> {
    if (queue === this.persistedQueue) return;
    this.persistedQueue = null;
    await this.store.writeQueue(queue);
    this.persistedQueue = queue;
  }

  // ───────────────────────────────────────────────────── drafts ──
  // ADR-005: "drafts autosave to SQLite on every keystroke", so the crash that
  // loses half an entry — the complaint that made this a requirement — cannot
  // happen.

  saveDraft(key: string, value: unknown): Promise<void> {
    return this.store.writeDraft(key, value);
  }

  readDraft<T>(key: string): Promise<T | null> {
    return this.store.readDraft<T>(key);
  }

  clearDraft(key: string): Promise<void> {
    return this.store.clearDraft(key);
  }

  listDrafts(): Promise<{ key: string; value: unknown; savedAt: string }[]> {
    return this.store.listDrafts();
  }
}

/**
 * Whether to try the send at all. Android's "internet reachable" is the
 * OS probing a Google URL; behind a proxy, a captive-style Wi-Fi, a VPN or a
 * region that blocks that URL it stays false while our own host answers fine,
 * and trusting it left every queued change on the phone for good. So only a
 * missing link skips the send; a link the OS could not validate is tried, and a
 * failure there is handled by the backoff.
 */
async function isConnected(): Promise<boolean> {
  try {
    const state = await Network.getNetworkStateAsync();
    return state.isConnected ?? state.isInternetReachable ?? true;
  } catch {
    return true;
  }
}

/**
 * Whether the current connection is one the user allows sync over. "Both" is
 * always allowed; the specific choices are matched against the interface type.
 *
 * Fail-open on both fronts: if the preference or the network type can't be
 * read, we sync rather than silently stall a ledger. An unknown type only
 * happens off real phones (web/desktop), where "Wi‑Fi only" is not a
 * meaningful gate anyway, and a genuinely bad request is caught by the backoff.
 */
async function networkAllowed(): Promise<boolean> {
  const preference = await loadSyncNetworkPreference().catch(() => SyncNetworkPreference.Both);
  if (preference === SyncNetworkPreference.Both) return true;
  try {
    const { type } = await Network.getNetworkStateAsync();
    return networkAllows(preference, type);
  } catch {
    return true;
  }
}

async function describeFunctionError(error: unknown): Promise<string> {
  const context = (error as { context?: Response }).context;
  if (context && typeof context.json === 'function') {
    try {
      const body = (await context.json()) as { code?: string; message?: string };
      if (body?.message) return body.code ? `${body.code}: ${body.message}` : body.message;
    } catch {
      /* fall through */
    }
  }
  return error instanceof Error ? error.message : String(error);
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

function withoutGroups<T>(map: Record<string, T>, groups: readonly string[]): Record<string, T> {
  if (groups.length === 0) return map;
  return Object.fromEntries(Object.entries(map).filter(([id]) => !groups.includes(id)));
}

export const syncEngine = new SyncEngine();

/**
 * Groups in the mirror the server says this person is no longer in. Nothing
 * when the server did not say (an older deploy), and never a group with a
 * mutation still queued — that is one the server has not been told about yet.
 */
export function groupsNoLongerMine(
  mirror: MirrorState,
  queue: readonly QueuedMutation[],
  memberOf: readonly string[] | undefined,
  twoStepRequired: readonly string[] = [],
): string[] {
  if (!memberOf) return [];
  const mine = new Set([...memberOf, ...twoStepRequired]);
  const queued = new Set(queue.map((mutation) => mutation.groupId));
  // Unsent work protects only a group the server has never seen (made offline, no cursor yet). For a
  // group it already listed, queued edits can never land once we are out of it, and they used to keep
  // a removed vendor's company on the phone for good.
  return Object.keys(mirror.tables[SyncTable.Groups] ?? {}).filter(
    (groupId) =>
      !mine.has(groupId) && !(queued.has(groupId) && !((mirror.cursors[groupId] ?? 0) > 0)),
  );
}

/**
 * The signed-in profile id, or undefined. Never throws: a sync must not fail because the session
 * could not be read (no auth client, a storage error), it only skips what needs the viewer.
 */
async function signedInProfileId(): Promise<string | undefined> {
  try {
    const { data } = await backend.auth.getSession();
    return data.session?.user.id;
  } catch {
    return undefined;
  }
}
