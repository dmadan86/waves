/**
 * Wiring the sync engine to the app's lifecycle (ADR-005 / TDR §4 step 2).
 *
 * The engine syncs "on connectivity, foreground or push". This is where those
 * three become real events: AppState for foreground, expo-network for the
 * moment a dead zone ends, and a timer as the backstop for everything else.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';
import * as Network from 'expo-network';
import { randomUUID } from 'expo-crypto';

import {
  isPoolGroup,
  materialiseGroup,
  MutationKind,
  pendingMutations,
  poolExpensePayload,
} from '@waves/core';
import type { MutationEnvelope } from '@waves/core';

import { DemoWriteBlockedError, touchesDemo } from '@/demo/guard';
import { requestDemoGate } from '@/demo/gateStore';
import { useAuth } from '@/lib/auth';
import { reportHandled } from '@/lib/observability';
import { startupMark } from '@/lib/startupMarks';
import { flushReceiptQueue } from '@/lib/receiptQueue';
import { clearImageCache } from '@/lib/storage/imageCache';
import { scheduleThumbPrefetch } from '@/lib/storage/thumbPrefetch';
import { evictGroupThumbs } from '@/lib/storage/thumbStore';

import { createForegroundPoll } from '@/e2ee/poll';
import { hasCoupleSpace, startE2ee, stopE2ee, syncE2ee } from '@/e2ee/runtime';

import { syncEngine, type SyncState } from './engine';
import { clearLocalPrivateData } from './localWipe';
import {
  destroyedBy,
  forgetSignOutMark,
  Retention,
  retentionExpired,
  retentionVerdict,
  takeSessionEnd,
  type SessionEnd,
} from './retention';

/**
 * Everything but `lastSyncedAt`, which moves on every 30s poll even when the
 * poll changed nothing. Carrying it here re-rendered every `useSync()` reader
 * in the app twice a minute; the few that care read `hasSynced` (did this
 * session's first sync land?) or `useLastSyncedAt()` for the time itself.
 */
interface SyncContextValue extends Omit<SyncState, 'lastSyncedAt'> {
  /** This session's first sync has succeeded (`lastSyncedAt` is set). */
  hasSynced: boolean;
  /** Queue a mutation. Resolves once it is durably on disk, not once it syncs. */
  mutate: (
    kind: MutationKind,
    groupId: string,
    payload: Record<string, unknown>,
    clientMutationId?: string,
  ) => Promise<string>;
  flush: (groupIds?: string[]) => Promise<void>;
  flushGroup: (groupId: string) => Promise<boolean>;
  retry: (clientMutationId: string) => Promise<void>;
  discard: (clientMutationId: string) => Promise<void>;
  /** Forget a group locally after leaving it — see `SyncEngine.forgetGroup`. */
  forgetGroup: (groupId: string) => Promise<void>;
  /** True when there is unsent work — the UI says "syncing" rather than lying. */
  pendingCount: number;
}

const SyncContext = createContext<SyncContextValue | null>(null);
const LastSyncedContext = createContext<string | null>(null);

/**
 * Close out a session, destroying exactly what its ending earns.
 *
 * The two endings are not the same event, and running one wipe for both is the
 * bug `retention.ts` documents at length: a revoked token used to arrive here
 * as an indistinguishable null session and take the unsent queue with it.
 * `destroyedBy` answers the question once, in a pure function that is tested;
 * this only carries the answer out.
 *
 * A deliberate departure is unchanged, deliberately — same wipe, same order,
 * same crypto-erase. What is new is the other branch, which keeps the three
 * things nothing else in the world holds a copy of: the mutation queue, the
 * drafts, and the receipt bytes taken from a bill that is already in the bin.
 */
async function endSession(ownerId: string, reason: SessionEnd): Promise<void> {
  const scope = destroyedBy(reason);
  if (scope.unsent) {
    // `clearLocalPrivateData` is the whole wipe — queue, drafts, receipts,
    // credentials, cache and key — and the only path that reaches it.
    await clearLocalPrivateData(ownerId);
    return;
  }

  const failures: unknown[] = [];
  // Stamped with the owner in the same transaction that drops the mirror: work
  // that cannot say whose it is may never be adopted by anybody.
  await syncEngine.retainUnsent(ownerId).catch((error: unknown) => failures.push(error));
  if (scope.cache) {
    try {
      clearImageCache();
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length > 0) throw failures[0];
}

/**
 * Decide what the account now signing in inherits from the last one.
 *
 * Three answers, and two of them are cheap. Nothing held: the common case, and
 * the only one on a phone that has never lost a session. The same account back
 * inside the window: drop the stamp and let `hydrate` read its own queue.
 * Anybody else, or too long ago: destroy it *before* this session hydrates,
 * because a queue drained under the wrong session would write one person's
 * expenses into another person's groups — a worse outcome than the loss this
 * whole change exists to prevent.
 *
 * The verdict is pure and tested; the failure path is not silent, because a
 * device that cannot read its own stamp is holding data nobody can attribute.
 */
async function settleRetainedWork(signingInAs: string): Promise<void> {
  const retained = await syncEngine.retainedWork().catch((error: unknown) => {
    reportHandled(error, 'sync.readRetained');
    return null;
  });
  const verdict = retentionVerdict(retained, signingInAs, Date.now());
  if (verdict === Retention.Nothing || !retained) return;
  if (verdict === Retention.Adopt) {
    await syncEngine.adoptRetained().catch((error: unknown) => {
      reportHandled(error, 'sync.adoptRetained');
    });
    return;
  }
  await clearLocalPrivateData(retained.ownerId).catch((error: unknown) => {
    reportHandled(error, 'sync.discardRetained');
  });
}

/**
 * A launch with nobody signed in, where the last session ended on its own.
 *
 * This is the only moment the window in `retention.ts` can be enforced for
 * somebody who never comes back: every other check hangs off a sign-in, and a
 * phone left in a drawer has none. Anything still held past the window goes,
 * under the id it was stamped with.
 */
async function sweepExpiredRetention(): Promise<void> {
  const retained = await syncEngine.retainedWork().catch(() => null);
  if (!retained || !retentionExpired(retained, Date.now())) return;
  await clearLocalPrivateData(retained.ownerId);
}

/**
 * Send whatever receipt captures are still parked on this device.
 *
 * A receipt is the one thing the app takes from somebody that it cannot re-ask
 * for — the bill is in the bin by the time the upload fails — so an interrupted
 * upload has to finish itself. The bytes and the queue entry are already on
 * disk (see `receiptQueue`); this is what picks them up again, and it lives
 * here rather than on the expense screen because the three moments that matter
 * are the three this provider already listens for: the app launching into a
 * signed-in session, coming back to the foreground, and finding a network. None
 * of them involve the expense being on screen, and the old wiring — a `useEffect`
 * inside the receipts gallery — meant a person who added a receipt and walked
 * away had nothing running to send it.
 *
 * Everything is best-effort and nothing throws into a screen: a capture that
 * cannot be sent stays in the queue, visible as an unsent tile with a retry.
 */
async function resumeReceiptUploads(): Promise<void> {
  try {
    const result = await flushReceiptQueue();
    // Each upload recorded an attachment row server-side; pull it down so the
    // optimistic tile is replaced by the real receipt rather than doubling it.
    if (result.uploadedExpenseIds.length > 0) await syncEngine.flush();
  } catch (error) {
    reportHandled(error, 'sync.resumeReceiptUploads');
  }
}

export function SyncProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const [state, setState] = useState<SyncState>(() => syncEngine.getState());
  const signedIn = Boolean(session);
  const ownerId = session?.user?.id ?? null;
  // Who is signed in, held across the render in which they stop being — both
  // endings need the id (one to wipe under, one to stamp the hold with), and by
  // the time either runs the session is gone. Null when signed out, which is
  // also the "was anybody here?" test the old boolean served.
  const lastOwnerId = useRef<string | null>(ownerId);
  // The in-flight cleanup, if any — the wipe, the retain, or the expiry sweep a
  // signed-out launch runs. Leaving does not block on it, but the next sign-in
  // must: the receipt queue and image cache are device-global, so a cleanup
  // still deleting when a new account signs in would wipe the new session's
  // freshly-hydrated data. Awaiting it first serialises the two.
  const pendingCleanup = useRef<Promise<void> | null>(null);

  useEffect(() => syncEngine.subscribe(setState), []);

  // Every sync that lands is a chance a new image arrived in one of the groups:
  // keep a small copy of each on the phone so it draws instantly and offline
  // (`lib/storage/thumbPrefetch`). Cheap when nothing is new — the plan skips
  // everything already on disk — so it rides every successful sync.
  useEffect(() => {
    if (!signedIn) return;
    let seen: string | null = null;
    return syncEngine.subscribe((next) => {
      if (!next.hydrated || next.lastSyncedAt === null || next.lastSyncedAt === seen) return;
      seen = next.lastSyncedAt;
      scheduleThumbPrefetch(next.mirror);
      // A sync cycle landed: the couple mailbox is worth a look too.
      void syncE2ee();
    });
  }, [signedIn]);

  useEffect(() => {
    if (!signedIn) {
      // The session is gone — but *why* it is gone decides what may be deleted,
      // and this is the last place that knows. `takeSessionEnd` spends the mark
      // `lib/auth`'s `signOut` leaves; anything unmarked is a session nobody
      // asked to end, and keeps the work that has reached nobody (retention.ts).
      //
      // Worth reporting rather than swallowing — a wipe that failed is a privacy
      // problem, not a cosmetic one — but not worth throwing at a screen
      // mid-sign-out. The promise is kept (never rejects — the catch resolves
      // it) so the next sign-in can await its completion before hydrating.
      const departing = lastOwnerId.current;
      if (departing !== null) {
        pendingCleanup.current = endSession(departing, takeSessionEnd()).catch((error: unknown) =>
          reportHandled(error, 'sync.endSession'),
        );
      } else {
        // A launch onto the sign-in door. The one moment a hold left by a
        // session that ended months ago, on a phone nobody came back to, can be
        // noticed at all.
        pendingCleanup.current = sweepExpiredRetention().catch((error: unknown) =>
          reportHandled(error, 'sync.sweepRetention'),
        );
      }
      lastOwnerId.current = null;
      syncEngine.stop();
      stopE2ee();
      return;
    }

    // One account swapped for another with no signed-out frame between: the
    // leaving account's cached images and signed URLs are bearer links to its
    // private photos, so the arriving one must not be served them.
    if (lastOwnerId.current !== null && lastOwnerId.current !== ownerId) {
      stopE2ee();
      clearImageCache();
    }
    lastOwnerId.current = ownerId;
    // A mark that was never spent — a `signOut` that threw before the session
    // actually ended — must not sit armed waiting for the next revoked token.
    forgetSignOutMark();
    let cancelled = false;
    void (async () => {
      // A prior sign-out's cleanup may still be deleting the device-global
      // receipt queue / image cache. Let it finish before this session hydrates,
      // or it would delete data the new account just wrote.
      const priorCleanup = pendingCleanup.current;
      if (priorCleanup) {
        await priorCleanup;
        pendingCleanup.current = null;
        if (cancelled) return;
      }
      // Before anything is read off disk: is what is on disk this account's?
      // A queue held for somebody else is destroyed here, while there is still
      // nothing of this session's to confuse it with — and crucially before
      // `flush`, which would otherwise send the previous owner's mutations
      // under this session's token.
      startupMark('syncEffectStart');
      if (ownerId !== null) await settleRetainedWork(ownerId);
      startupMark('retainedSettled');
      if (cancelled) return;
      // Nothing awaits this, so anything thrown here would surface as an
      // uncaught promise rejection over whatever screen happens to be up.
      // `flush` hydrates too, and records the failure where the banner can
      // read it.
      await syncEngine.hydrate().catch((error: unknown) => {
        reportHandled(error, 'sync.hydrate');
      });
      if (cancelled) return;
      syncEngine.start();
      void syncEngine.flush();
      // Load the couple space from disk, tell the server about this phone, pick up mail.
      if (ownerId !== null)
        void startE2ee(ownerId).catch((error: unknown) => reportHandled(error, 'e2ee.start'));
      // Launch is the moment an upload the app was killed mid-way through gets
      // picked back up. It runs after the wipe-then-hydrate dance above, so a
      // previous account's cleanup can never delete the bytes this one is sending.
      void resumeReceiptUploads();
    })();

    return () => {
      cancelled = true;
      syncEngine.stop();
    };
    // `ownerId` is only recorded for the wipe, but it is a render value read in
    // here, so it belongs in the list. It changes exactly when `signedIn` does
    // — or when one account is swapped for another without a signed-out frame
    // between, which is the case the ref exists to survive.
  }, [signedIn, ownerId]);

  // Coming back to the app is the most likely moment for the world to have
  // moved on without us.
  useEffect(() => {
    if (!signedIn) return;
    // Start from where the app is now, not from the last event this listener
    // saw: a session that ended while backgrounded took its listener with it,
    // so the 'active' that would have resumed the poll was never heard, and a
    // fresh sign-in would otherwise inherit the pause for the whole session.
    // A partner's couple-space edit has no push; poll its mailbox while the app is on screen.
    const couplePoll = createForegroundPoll(syncE2ee, hasCoupleSpace, 10_000);
    if (AppState.currentState === 'background') syncEngine.pause();
    else {
      syncEngine.resume();
      couplePoll.start();
    }
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        syncEngine.resume();
        couplePoll.start();
        void syncEngine.flush();
        void syncE2ee();
        void resumeReceiptUploads();
      } else if (next === 'background') {
        // No poll while nobody is looking; the flush above catches up on return.
        // Not on 'inactive' — that is a pulled-down notification shade or an
        // incoming call, and the app is still on screen.
        syncEngine.pause();
        couplePoll.stop();
      }
    });
    return () => {
      subscription.remove();
      couplePoll.stop();
    };
  }, [signedIn]);

  // And the moment a dead zone ends.
  useEffect(() => {
    if (!signedIn) return;
    const subscription = Network.addNetworkStateListener((networkState) => {
      if (networkState.isConnected) {
        void syncEngine.flush();
        void resumeReceiptUploads();
      }
    });
    return () => subscription.remove();
  }, [signedIn]);

  const mutate = useCallback(
    async (
      kind: MutationKind,
      groupId: string,
      payload: Record<string, unknown>,
      clientMutationId?: string,
    ): Promise<string> => {
      // Every write goes through here (the comment above `mutate` says why),
      // which makes this the one place a demo id — the group itself, one of
      // its members, one of its expenses, its settlement — has to be caught
      // for the promise never to be kept to the server. Nothing is enqueued,
      // nothing touches SQLite; the person sees the demo sheet instead (see
      // `DemoGateHost`, which is the thing actually listening for this).
      if (touchesDemo(groupId, payload)) {
        requestDemoGate();
        throw new DemoWriteBlockedError();
      }
      // Share-it households: every new group expense (add form, voice, quick
      // add, SMS) pools unless the writer set `splitThisOne`. The one place.
      let body = payload;
      if (kind === MutationKind.ExpenseCreate) {
        const { mirror, queue } = syncEngine.getState();
        const group = materialiseGroup(mirror, queue, groupId) as
          { ledger_mode?: string } | undefined;
        if (isPoolGroup(group)) body = poolExpensePayload(payload);
        else if ('splitThisOne' in payload) {
          body = { ...payload };
          delete body.splitThisOne;
        }
      }
      const envelope: MutationEnvelope = {
        clientMutationId: clientMutationId ?? randomUUID(),
        kind,
        groupId,
        clientCreatedAt: new Date().toISOString(),
        // JSON has no bigint: exact split amounts arrive as bigint and go out as decimal strings.
        payload: JSON.parse(
          JSON.stringify(body, (_key, value: unknown) =>
            typeof value === 'bigint' ? value.toString() : value,
          ),
        ) as Record<string, unknown>,
      };
      await syncEngine.enqueue(envelope);
      return envelope.clientMutationId;
    },
    [],
  );

  // The engine methods never change, so neither do these: a screen that only
  // mutates, or lists `flush` in an effect's dependencies, is not re-run by a
  // sync landing.
  const actions = useMemo(
    () => ({
      mutate,
      flush: (groupIds?: string[]) => syncEngine.flush({ groupIds }),
      flushGroup: (groupId: string) => syncEngine.flushGroup(groupId),
      retry: (id: string) => syncEngine.retry(id),
      discard: (id: string) => syncEngine.discard(id),
      // A group this device forgets takes its kept images with it.
      forgetGroup: (groupId: string) =>
        syncEngine.forgetGroup(groupId).then(() => evictGroupThumbs(groupId)),
    }),
    [mutate],
  );

  // Keyed on each field, not on `state`: every engine update is a new `state`
  // object, and a quiet poll is one that changes only `lastSyncedAt` (the
  // engine keeps `mirror`, `queue` and `rejected` by reference when nothing
  // moved) — so that tick no longer reaches the readers of this context.
  const {
    status,
    hydrated,
    deferredLoaded,
    mirror,
    queue,
    rejected,
    lastError,
    lastSyncedAt,
    twoStepRequired,
    catchUp,
  } = state;
  const hasSynced = lastSyncedAt !== null;
  const value = useMemo<SyncContextValue>(
    () => ({
      status,
      hydrated,
      deferredLoaded,
      mirror,
      queue,
      rejected,
      twoStepRequired,
      lastError,
      hasSynced,
      catchUp,
      ...actions,
      // What is genuinely still on its way. A refused mutation stays in the
      // queue so its row stays on screen, but it is not in flight — counting it
      // as pending would show a "sending…" that never finishes.
      pendingCount: pendingMutations(queue).length,
    }),
    [
      status,
      hydrated,
      deferredLoaded,
      mirror,
      queue,
      rejected,
      twoStepRequired,
      lastError,
      hasSynced,
      catchUp,
      actions,
    ],
  );

  return (
    <SyncContext.Provider value={value}>
      <LastSyncedContext.Provider value={lastSyncedAt}>{children}</LastSyncedContext.Provider>
    </SyncContext.Provider>
  );
}

export function useSync(): SyncContextValue {
  const value = useContext(SyncContext);
  if (!value) throw new Error('useSync must be used inside SyncProvider');
  return value;
}

/**
 * When this session last synced successfully (server time), or null before the
 * first. Its own context, so only the readers that need the time itself
 * re-render when a poll lands.
 */
export function useLastSyncedAt(): string | null {
  return useContext(LastSyncedContext);
}

/**
 * ADR-005: drafts autosave on every keystroke, so a crash mid-entry costs
 * nothing. Writes are debounced only enough to avoid one disk write per
 * character; the last value always lands.
 */
export function useDraft<T>(key: string, value: T, options: { enabled?: boolean } = {}): void {
  const enabled = options.enabled ?? true;
  // Serialised rather than held in a ref: a form rebuilds its value object on
  // every render, so depending on the object itself would reset the debounce
  // timer forever and the draft would never actually be written.
  const serialised = useMemo(() => JSON.stringify(value), [value]);

  useEffect(() => {
    if (!enabled) return;
    if (serialised === undefined) return;
    const timer = setTimeout(() => {
      // A draft is a convenience. Losing one to a busy disk is a shame; showing
      // somebody a crash dialog in the middle of typing an expense is worse.
      void syncEngine
        .saveDraft(key, JSON.parse(serialised) as T)
        .catch((error: unknown) => reportHandled(error, 'sync.saveDraft'));
    }, 300);
    return () => clearTimeout(timer);
  }, [key, serialised, enabled]);
}

/** Read a saved draft once, on mount. */
export function useRestoredDraft<T>(key: string): { draft: T | null; loading: boolean } {
  const [draft, setDraft] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void syncEngine
      .readDraft<T>(key)
      .then((value) => {
        if (active) setDraft(value);
      })
      .catch((error: unknown) => reportHandled(error, 'sync.readDraft'))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [key]);

  return { draft, loading };
}

export function clearDraft(key: string): Promise<void> {
  return syncEngine.clearDraft(key);
}
