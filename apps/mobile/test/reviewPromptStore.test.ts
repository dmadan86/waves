import { beforeEach, describe, expect, it, vi } from 'vitest';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { reviewPrompt as rp } from '@waves/core';

import { markSessionError, resetSessionError, sessionHadError } from '@/lib/reviewPrompt/session';
import {
  REVIEW_STATE_KEY,
  clearReviewPending,
  loadReviewState,
  noteWow,
  resetReviewUpdates,
  reviewPending,
  saveReviewState,
  updateReviewState,
  subscribeReviewPending,
} from '@/lib/reviewPrompt/store';

const flush = () => new Promise((r) => setTimeout(r, 10));

beforeEach(async () => {
  await AsyncStorage.clear();
  clearReviewPending();
  resetSessionError();
  resetReviewUpdates();
  vi.restoreAllMocks();
});

describe('review prompt store', () => {
  it('counts a wow, persists it, marks pending and tells subscribers', async () => {
    const seen = vi.fn();
    const off = subscribeReviewPending(seen);
    noteWow('voice_expense');
    await flush();
    expect(reviewPending()).toBe(true);
    expect(seen).toHaveBeenCalledTimes(1);
    expect((await loadReviewState())!.wow.voice_expense).toBe(1);
    off();
  });

  it('two wows make the core say ask once the install is old enough', async () => {
    const old = Date.now() - 4 * 86_400_000;
    await saveReviewState({ ...rp.emptyReviewState(old) });
    noteWow('voice_expense');
    await flush();
    noteWow('voice_expense');
    await flush();
    const state = (await loadReviewState())!;
    const ctx = { now: Date.now(), appVersion: '1.4.2', sessionHadError: false, signedIn: true };
    expect(rp.decideReviewPrompt(state, ctx)).toEqual({ ask: true });
    expect(rp.decideReviewPrompt(state, { ...ctx, sessionHadError: true })).toEqual({
      ask: false,
      reason: 'session_error',
    });
  });

  it('survives corrupted storage and keeps unknown fields', async () => {
    await AsyncStorage.setItem(REVIEW_STATE_KEY, '{not json');
    expect((await loadReviewState(5))!.installedAt).toBe(5);
    await AsyncStorage.setItem(
      REVIEW_STATE_KEY,
      JSON.stringify({ v: 1, installedAt: 1, future: 'x' }),
    );
    noteWow('voice_expense');
    await flush();
    expect(JSON.parse((await AsyncStorage.getItem(REVIEW_STATE_KEY))!).future).toBe('x');
  });

  it('remembers a session error', () => {
    expect(sessionHadError()).toBe(false);
    markSessionError();
    expect(sessionHadError()).toBe(true);
  });

  it('a failed read is not "empty": nothing is written over the stored history', async () => {
    const saved = JSON.stringify({ ...rp.emptyReviewState(1), optedOut: true });
    await AsyncStorage.setItem(REVIEW_STATE_KEY, saved);
    vi.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('read failed'));
    expect(await loadReviewState()).toBeNull();
    vi.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('read failed'));
    expect(await updateReviewState((s) => s)).toBeNull();
    expect(await AsyncStorage.getItem(REVIEW_STATE_KEY)).toBe(saved);
  });

  it('serializes overlapping updates so no count is lost', async () => {
    await Promise.all(
      Array.from({ length: 5 }, () => updateReviewState((s) => rp.recordWow(s, 'voice_expense'))),
    );
    expect((await loadReviewState())!.wow.voice_expense).toBe(5);
    noteWow('voice_expense');
    noteWow('voice_expense');
    await flush();
    expect((await loadReviewState())!.wow.voice_expense).toBe(7);
  });

  it('reports a failed write as null and keeps a retained change for the next update', async () => {
    await saveReviewState(rp.emptyReviewState(1));
    vi.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(new Error('disk full'));
    expect(await updateReviewState((s) => rp.recordWow(s, 'voice_expense'), 1, true)).toBeNull();
    expect((await loadReviewState())!.wow.voice_expense ?? 0).toBe(0);
    await updateReviewState((s) => s);
    expect((await loadReviewState())!.wow.voice_expense).toBe(1);
  });

  it('does not keep a failed change that was not retained', async () => {
    await saveReviewState(rp.emptyReviewState(1));
    vi.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(new Error('disk full'));
    expect(await updateReviewState((s) => rp.recordWow(s, 'voice_expense'))).toBeNull();
    await updateReviewState((s) => s);
    expect((await loadReviewState())!.wow.voice_expense ?? 0).toBe(0);
  });

  it('a wow whose read failed does not mark the prompt pending', async () => {
    vi.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('read failed'));
    noteWow('voice_expense');
    await flush();
    expect(reviewPending()).toBe(false);
  });
});
