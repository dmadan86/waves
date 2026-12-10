/**
 * Over-the-air updates, picked up while the app is open.
 *
 * `expo-updates` on its own downloads a new update at launch and then sits on
 * it until the *next* cold start, which on a phone that is never closed can be
 * days. This module asks the server itself — on launch, once the first screen
 * is up, and on coming back to the foreground at most every half hour — and
 * downloads what it finds. When an update is waiting, `useOtaUpdate()` says so
 * and the banner offers "Restart".
 *
 * Restarting goes through `restartIntoUpdate`, which first writes down where
 * the person is (the screen and its safe query params) so the reloaded app can
 * put them back there. `takeOtaResume` reads that note once, and only within
 * two minutes of it being written.
 *
 * Every native call is reached through `loadUpdates()` (an optional-module
 * probe, then a `require`), so a build without `expo-updates`, web, and a
 * development build simply never see an update.
 */

import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  buildResumeRecord,
  resumeHref,
  shouldCheckForUpdate,
  type OtaCheckTrigger,
} from '@/lib/otaUpdatePolicy';
import { loadUpdates, restartApp, type UpdatesModule } from '@/lib/restart';

const RESUME_KEY = 'waves.otaResume';

interface OtaState {
  /** An update is downloaded and waiting for a restart. */
  readonly pending: boolean;
  /** "Not now" was tapped this session. Not stored: the next launch asks again. */
  readonly dismissed: boolean;
}

let state: OtaState = { pending: false, dismissed: false };
let lastCheckAt: number | null = null;
let inFlight = false;
let watching = false;
const listeners = new Set<() => void>();

function set(next: Partial<OtaState>): void {
  const merged = { ...state, ...next };
  if (merged.pending === state.pending && merged.dismissed === state.dismissed) return;
  state = merged;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const read = (): OtaState => state;

/** The current state, outside React. */
export function getOtaUpdateState(): OtaState {
  return state;
}

/** Whether an update is waiting, and whether the offer was put away. */
export function useOtaUpdate(): OtaState {
  return useSyncExternalStore(subscribe, read, read);
}

/**
 * The updates module when this build can actually take an OTA update: native,
 * linked, enabled, and not a development bundle (where every call rejects).
 */
function usableUpdates(): UpdatesModule | null {
  if (typeof __DEV__ !== 'undefined' && __DEV__) return null;
  const updates = loadUpdates();
  return updates?.isEnabled === true ? updates : null;
}

/** Whether this build takes OTA updates at all. */
export function otaUpdatesSupported(): boolean {
  return usableUpdates() !== null;
}

/**
 * Follow the native updates state, once per process. Catches an update that
 * `expo-updates` downloaded by itself at launch, which no JS check would report.
 */
export function watchOtaState(): void {
  if (watching) return;
  const updates = usableUpdates();
  if (!updates) return;
  watching = true;
  try {
    if (updates.latestContext?.isUpdatePending) set({ pending: true });
    updates.addUpdatesStateChangeListener?.((event) => {
      if (event?.context?.isUpdatePending) set({ pending: true });
    });
  } catch {
    // An older expo-updates without the emitter: the JS check still works.
  }
}

/** Tell the banner an update was downloaded somewhere else (the settings screen). */
export function markOtaPending(): void {
  set({ pending: true });
}

/** "Not now": hidden for the rest of this session. */
export function dismissOtaBanner(): void {
  set({ dismissed: true });
}

/**
 * Ask the server for a newer update and download it. Never rejects.
 *
 * Skipped when one is already waiting, when a check is running (ours or the
 * native launch check), and — for a foreground return — when the last ask was
 * under half an hour ago.
 */
export async function checkForOtaUpdate(
  trigger: OtaCheckTrigger,
  now: number = Date.now(),
): Promise<void> {
  const updates = usableUpdates();
  if (!updates?.checkForUpdateAsync || !updates.fetchUpdateAsync) return;
  if (state.pending || inFlight) return;
  if (!shouldCheckForUpdate(trigger, now, lastCheckAt)) return;
  const native = updates.latestContext;
  if (native?.isUpdatePending) {
    set({ pending: true });
    return;
  }
  // The launch check `expo-updates` runs by itself is still going; its result
  // arrives through `watchOtaState`. Try again on the next foreground.
  if (native?.isChecking || native?.isDownloading) return;
  lastCheckAt = now;
  inFlight = true;
  try {
    const { isAvailable } = await updates.checkForUpdateAsync();
    if (!isAvailable) return;
    const { isNew } = await updates.fetchUpdateAsync();
    if (isNew) set({ pending: true });
  } catch {
    // Offline, rate-limited or refused: nothing to show, and the next
    // foreground after the throttle tries again.
  } finally {
    inFlight = false;
  }
}

/**
 * Note where the person is, then restart into the downloaded update.
 *
 * Resolves `false` if the restart was refused (and drops the note, so a later
 * cold start does not jump anywhere); in the ordinary case it never resolves,
 * because the runtime is gone.
 */
export async function restartIntoUpdate(
  pathname: string | null | undefined,
  params: Readonly<Record<string, unknown>> | null | undefined,
): Promise<boolean> {
  const record = buildResumeRecord(pathname, params, Date.now());
  try {
    if (record) await AsyncStorage.setItem(RESUME_KEY, JSON.stringify(record));
    else await AsyncStorage.removeItem(RESUME_KEY);
  } catch {
    // Storage refused: restart anyway, the person lands on Home.
  }
  const restarted = await restartApp();
  if (!restarted) await AsyncStorage.removeItem(RESUME_KEY).catch(() => undefined);
  return restarted;
}

let taken: Promise<string | null> | null = null;

/**
 * The screen to reopen after an update restart, read and erased once per
 * process. Null when there is none, it is stale, or it is not safe to replay.
 */
export function takeOtaResume(): Promise<string | null> {
  taken ??= (async () => {
    try {
      const raw = await AsyncStorage.getItem(RESUME_KEY);
      if (raw === null) return null;
      await AsyncStorage.removeItem(RESUME_KEY);
      return resumeHref(JSON.parse(raw), Date.now());
    } catch {
      return null;
    }
  })();
  return taken;
}

/** Tests only: a fresh process. */
export function resetOtaUpdateForTest(): void {
  state = { pending: false, dismissed: false };
  lastCheckAt = null;
  inFlight = false;
  watching = false;
  taken = null;
  listeners.clear();
}
