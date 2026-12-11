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
  /** Not for this import (too small, a guest, the bonus is off). A later import may ask again. */
  | { readonly kind: 'none' }
  /** Not yet: the entries have not all synced, or the network failed. Ask again later. */
  | { readonly kind: 'pending'; readonly syncing: boolean };

/**
 * The edge function's answer, as an outcome. `imported` is how many entries this
 * phone has just imported: a NOT_ENOUGH the import could never meet is final, one
 * it can meet once the queue drains is pending.
 */
export function readSwitcherBonus(data: unknown, imported: number): SwitcherBonusOutcome {
  const body = (data ?? {}) as {
    granted?: unknown;
    reason?: unknown;
    questions?: unknown;
    needed?: unknown;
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
      const needed = typeof body.needed === 'number' ? body.needed : Number.POSITIVE_INFINITY;
      return imported >= needed ? { kind: 'pending', syncing: true } : { kind: 'none' };
    }
    default:
      return { kind: 'pending', syncing: false };
  }
}

/** Ask the server once. Never throws: a failure is `pending`. */
export async function requestSwitcherBonus(imported: number): Promise<SwitcherBonusOutcome> {
  try {
    const { data, error } = await backend.functions.invoke('switcher-bonus', { body: {} });
    if (error) return { kind: 'pending', syncing: false };
    return readSwitcherBonus(data, imported);
  } catch {
    return { kind: 'pending', syncing: false };
  }
}

// ─────────────────────────────────────────────────────── kept on the phone ──

/** Stop retrying after this many quiet attempts, or this long after the import. */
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
let inFlight: Promise<SwitcherBonusOutcome> | null = null;

/**
 * Ask for the bonus and remember the answer. `imported` is the size of the
 * import that earned it (0 for a retry, which reuses the stored figure).
 */
export function claimSwitcherBonus(
  ownerId: string,
  imported: number,
): Promise<SwitcherBonusOutcome> {
  if (inFlight) return inFlight;
  inFlight = (async () => {
    if (!ownerId || (await switcherBonusSettled(ownerId))) return { kind: 'done' } as const;
    const stored = await loadPendingSwitcherBonus(ownerId);
    const size = Math.max(imported, stored?.imported ?? 0);
    const outcome = await requestSwitcherBonus(size);
    if (outcome.kind === 'pending') {
      await keepPending(ownerId, {
        since: stored?.since ?? new Date().toISOString(),
        attempts: (stored?.attempts ?? 0) + 1,
        imported: size,
      });
    } else {
      await settle(ownerId, outcome.kind !== 'none');
    }
    return outcome;
  })().finally(() => {
    inFlight = null;
  });
  return inFlight;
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
