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

export async function loadReviewState(now: number = Date.now()): Promise<rp.ReviewPromptState> {
  try {
    return rp.parseReviewState(await AsyncStorage.getItem(REVIEW_STATE_KEY), now);
  } catch {
    return rp.emptyReviewState(now);
  }
}

export async function saveReviewState(state: rp.ReviewPromptState): Promise<void> {
  try {
    await AsyncStorage.setItem(REVIEW_STATE_KEY, rp.serializeReviewState(state));
  } catch {
    // Unsaved: at worst the next success asks the core again.
  }
}

/** Call once a wow action (a voice expense) has been saved. Never throws, never waits. */
export function noteWow(kind: rp.WowKind): void {
  void (async () => {
    const next = rp.recordWow(await loadReviewState(), kind);
    await saveReviewState(next);
    pending = true;
    listeners.forEach((l) => l());
  })().catch(() => {});
}
