/**
 * The switcher bonus: free Ask Waves questions, once, for bringing your history
 * from another money app.
 *
 * The server decides everything (`switcher-bonus` edge function over
 * `waves_switcher_bonus_claim`): whether the account may have it, whether
 * enough imported entries have reached it, and how many questions it is worth.
 * The app only asks, after an import, and words the answer. Nothing here can
 * mint a credit.
 *
 * The entries are queued on the phone and sync in the background, so the first
 * ask often arrives before they do. That answer (and being offline) is kept as
 * "pending" on this phone and asked again quietly later: on the import screen
 * and when Ask Waves opens. A refusal never reaches the screen as an error.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

import { backend } from '@/lib/backend';

export type SwitcherBonusOutcome =
  /** Paid now: `questions` free Ask questions are in the wallet. */
  | { readonly kind: 'granted'; readonly questions: number }
  /** Paid before, to this account or identity. Never ask again. */
  | { readonly kind: 'done' }
  /** Not for this account now (no verified identity, a guest, the bonus is off). A later import may ask again. */
  | { readonly kind: 'none' }
  /**
   * Not yet. `offline`: no answer from the server (it never counts toward giving up).
   * Otherwise the server has too few imported entries; `syncing` when this import alone
   * would meet the bar and the server has not seen all of it, so saying "once your
   * entries finish syncing" is true.
   */
  | { readonly kind: 'pending'; readonly syncing: boolean; readonly offline: boolean };

const OFFLINE: SwitcherBonusOutcome = { kind: 'pending', syncing: false, offline: true };

const count = (value: unknown): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;

/**
 * The edge function's answer, as an outcome. `imported` is how many entries this
 * phone has just imported. A NOT_ENOUGH stays pending whatever the size: the server
 * counts the whole account, and entries from an earlier import, or still in the
 * queue, may yet bring it over the bar.
 */
export function readSwitcherBonus(data: unknown, imported: number): SwitcherBonusOutcome {
  const body = (data ?? {}) as {
    granted?: unknown;
    reason?: unknown;
    questions?: unknown;
    needed?: unknown;
    found?: unknown;
  };
  if (body.granted === true) {
    const questions =
      typeof body.questions === 'number' && Number.isInteger(body.questions) && body.questions > 0
        ? body.questions
        : 0;
    return questions > 0 ? { kind: 'granted', questions } : { kind: 'done' };
  }
  switch (body.reason) {
    case 'ALREADY_GRANTED':
      return { kind: 'done' };
    case 'NOT_ELIGIBLE':
    case 'OFF':
      return { kind: 'none' };
    case 'NOT_ENOUGH': {
      const needed = count(body.needed);
      const found = count(body.found);
      // The date-spread bar can fail with every entry already there: only a server
      // that has not yet seen this whole import is still waiting on the sync.
      const syncing = needed !== null && found !== null && imported >= needed && found < imported;
      return { kind: 'pending', syncing, offline: false };
    }
    default:
      return OFFLINE;
  }
}

/** Ask the server once. Never throws: a failure is `pending`, offline. */
export async function requestSwitcherBonus(imported: number): Promise<SwitcherBonusOutcome> {
  try {
    const { data, error } = await backend.functions.invoke('switcher-bonus', { body: {} });
    if (error) return OFFLINE;
    return readSwitcherBonus(data, imported);
  } catch {
    return OFFLINE;
  }
}

// ─────────────────────────────────────────────────────── kept on the phone ──

/**
 * Stop retrying after this many answers from the server that still said "not
 * enough" (offline tries never count), or this long after the import.
 */
export const PENDING_MAX_ATTEMPTS = 12;
export const PENDING_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

export interface PendingSwitcherBonus {
  /** ISO timestamp of the import that earned it. */
  readonly since: string;
  readonly attempts: number;
  /** Entries that import added (for reading NOT_ENOUGH). */
  readonly imported: number;
}

const pendingKey = (ownerId: string): string => `waves.switcherBonus.pending.${ownerId}`;
const doneKey = (ownerId: string): string => `waves.switcherBonus.done.${ownerId}`;

/** Whether a pending claim is still worth asking about. */
export function pendingAlive(pending: PendingSwitcherBonus, now: number): boolean {
  const since = Date.parse(pending.since);
  return (
    pending.attempts < PENDING_MAX_ATTEMPTS &&
    Number.isFinite(since) &&
    now - since < PENDING_MAX_AGE_MS
  );
}

export async function loadPendingSwitcherBonus(
  ownerId: string,
): Promise<PendingSwitcherBonus | null> {
  if (!ownerId) return null;
  try {
    const raw = await AsyncStorage.getItem(pendingKey(ownerId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingSwitcherBonus>;
    if (typeof parsed.since !== 'string' || typeof parsed.attempts !== 'number') return null;
    return {
      since: parsed.since,
      attempts: parsed.attempts,
      imported: typeof parsed.imported === 'number' ? parsed.imported : 0,
    };
  } catch {
    return null;
  }
}

/** True once this phone has heard a final answer for this account. */
export async function switcherBonusSettled(ownerId: string): Promise<boolean> {
  if (!ownerId) return true;
  try {
    return (await AsyncStorage.getItem(doneKey(ownerId))) === '1';
  } catch {
    return false;
  }
}

async function settle(ownerId: string, forGood: boolean): Promise<void> {
  try {
    await AsyncStorage.removeItem(pendingKey(ownerId));
    if (forGood) await AsyncStorage.setItem(doneKey(ownerId), '1');
  } catch {
    // Asking again later costs one quiet call; nothing to do.
  }
}

async function keepPending(ownerId: string, value: PendingSwitcherBonus): Promise<void> {
  try {
    if (pendingAlive(value, Date.now())) {
      await AsyncStorage.setItem(pendingKey(ownerId), JSON.stringify(value));
    } else {
      await AsyncStorage.removeItem(pendingKey(ownerId));
    }
  } catch {
    // Best effort.
  }
}

/** One claim at a time per phone, wherever it is asked from. */
let inFlight: {
  readonly ownerId: string;
  readonly imported: number;
  readonly promise: Promise<SwitcherBonusOutcome>;
} | null = null;

async function claimOnce(ownerId: string, imported: number): Promise<SwitcherBonusOutcome> {
  if (!ownerId || (await switcherBonusSettled(ownerId))) return { kind: 'done' };
  const stored = await loadPendingSwitcherBonus(ownerId);
  const size = Math.max(imported, stored?.imported ?? 0);
  const outcome = await requestSwitcherBonus(size);
  if (outcome.kind === 'pending') {
    // A new import restarts the window; a retry keeps the one it had. Only an answer
    // from the server counts toward giving up: being offline never does.
    const fresh = imported > 0 || !stored;
    await keepPending(ownerId, {
      since: fresh ? new Date().toISOString() : stored.since,
      attempts: (fresh ? 0 : stored.attempts) + (outcome.offline ? 0 : 1),
      imported: size,
    });
  } else {
    await settle(ownerId, outcome.kind !== 'none');
  }
  return outcome;
}

/**
 * Ask for the bonus and remember the answer. `imported` is the size of the
 * import that earned it (0 for a retry, which reuses the stored figure).
 *
 * A call while one is in flight shares it only when it asks the same thing (same
 * account, no larger import); otherwise it runs after it, so a new import is
 * never answered with an older, smaller one's result.
 */
export function claimSwitcherBonus(
  ownerId: string,
  imported: number,
): Promise<SwitcherBonusOutcome> {
  const current = inFlight;
  if (current && current.ownerId === ownerId && imported <= current.imported) {
    return current.promise;
  }
  const promise: Promise<SwitcherBonusOutcome> = (
    current
      ? current.promise.catch(() => OFFLINE).then(() => claimOnce(ownerId, imported))
      : claimOnce(ownerId, imported)
  ).finally(() => {
    if (inFlight?.promise === promise) inFlight = null;
  });
  inFlight = { ownerId, imported, promise };
  return promise;
}

/** Retry a pending claim, if there is one worth retrying. Null when there is nothing to ask. */
export async function retryPendingSwitcherBonus(
  ownerId: string,
): Promise<SwitcherBonusOutcome | null> {
  const pending = await loadPendingSwitcherBonus(ownerId);
  if (!pending) return null;
  if (!pendingAlive(pending, Date.now())) {
    await keepPending(ownerId, pending);
    return null;
  }
  return claimSwitcherBonus(ownerId, 0);
}
