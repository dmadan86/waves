/**
 * The review-prompt state on this phone, and the one-line entry the success paths call.
 * The rules live in `reviewPrompt` in @waves/core; this file only reads, writes and tells the host.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

import { reviewPrompt as rp } from '@waves/core';

export const REVIEW_STATE_KEY = 'waves.reviewPrompt.v1';

type Listener = () => void;
const listeners = new Set<Listener>();
let pending = false;

export const subscribeReviewPending = (l: Listener): (() => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const reviewPending = (): boolean => pending;
export const clearReviewPending = (): void => {
  pending = false;
};

/** The saved state, or null when storage could not be read (never confused with "nothing saved"). */
export async function loadReviewState(
  now: number = Date.now(),
): Promise<rp.ReviewPromptState | null> {
  try {
    return rp.parseReviewState(await AsyncStorage.getItem(REVIEW_STATE_KEY), now);
  } catch {
    return null;
  }
}

export async function saveReviewState(state: rp.ReviewPromptState): Promise<boolean> {
  try {
    await AsyncStorage.setItem(REVIEW_STATE_KEY, rp.serializeReviewState(state));
    return true;
  } catch {
    return false;
  }
}

type Change = (state: rp.ReviewPromptState) => rp.ReviewPromptState;
let chain: Promise<unknown> = Promise.resolve();
/** Retained changes whose write failed; they ride along with the next successful update. */
const unsaved: Change[] = [];

/**
 * The only way state is written: one read-modify-write at a time, so overlapping updates cannot
 * lose a count. Resolves to the saved state, or null when the read or the write failed (nothing
 * is ever written over a state that could not be read). `retain` keeps a change whose write failed.
 */
export function updateReviewState(
  change: Change,
  now: number = Date.now(),
  retain = false,
): Promise<rp.ReviewPromptState | null> {
  const run = async (): Promise<rp.ReviewPromptState | null> => {
    const current = await loadReviewState(now);
    if (!current) return null;
    const next = [...unsaved, change].reduce((state, c) => c(state), current);
    if (!(await saveReviewState(next))) {
      if (retain) unsaved.push(change);
      return null;
    }
    unsaved.length = 0;
    return next;
  };
  const result = chain.then(run, run);
  chain = result.catch(() => {});
  return result;
}

/** Test seam. */
export const resetReviewUpdates = (): void => {
  chain = Promise.resolve();
  unsaved.length = 0;
};

/** Call once a voice expense has been saved. Never throws, never waits. */
export function noteWow(kind: rp.WowKind): void {
  void updateReviewState((s) => rp.recordWow(s, kind), Date.now(), true)
    .then((saved) => {
      if (!saved) return;
      pending = true;
      listeners.forEach((l) => l());
    })
    .catch(() => {});
}
