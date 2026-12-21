import { beforeEach, describe, expect, it, vi } from 'vitest';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { reviewPrompt as rp } from '@waves/core';

import { markSessionError, resetSessionError, sessionHadError } from '@/lib/reviewPrompt/session';
import {
  REVIEW_STATE_KEY,
  clearReviewPending,
  loadReviewState,
  noteWow,
  reviewPending,
  saveReviewState,
  subscribeReviewPending,
} from '@/lib/reviewPrompt/store';

const flush = () => new Promise((r) => setTimeout(r, 10));

beforeEach(async () => {
  await AsyncStorage.clear();
  clearReviewPending();
  resetSessionError();
});

describe('review prompt store', () => {
  it('counts a wow, persists it, marks pending and tells subscribers', async () => {
    const seen = vi.fn();
    const off = subscribeReviewPending(seen);
    noteWow('voice_expense');
    await flush();
    expect(reviewPending()).toBe(true);
    expect(seen).toHaveBeenCalledTimes(1);
    expect((await loadReviewState()).wow.voice_expense).toBe(1);
    off();
  });

  it('two wows make the core say ask once the install is old enough', async () => {
    const old = Date.now() - 4 * 86_400_000;
    await saveReviewState({ ...rp.emptyReviewState(old) });
    noteWow('voice_expense');
    await flush();
    noteWow('voice_expense');
    await flush();
    const state = await loadReviewState();
    const ctx = { now: Date.now(), appVersion: '1.4.2', sessionHadError: false, signedIn: true };
    expect(rp.decideReviewPrompt(state, ctx)).toEqual({ ask: true });
    expect(rp.decideReviewPrompt(state, { ...ctx, sessionHadError: true })).toEqual({
      ask: false,
      reason: 'session_error',
    });
  });

  it('survives corrupted storage and keeps unknown fields', async () => {
    await AsyncStorage.setItem(REVIEW_STATE_KEY, '{not json');
    expect((await loadReviewState(5)).installedAt).toBe(5);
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
});
