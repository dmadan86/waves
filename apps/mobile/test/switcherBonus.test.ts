/**
 * The switcher bonus on the phone: how each server answer is read, what is kept
 * for a quiet retry, and that a final answer stops the asking. The server's
 * rules are covered in packages/db/test/switcher-bonus.test.ts.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  claimSwitcherBonus,
  loadPendingSwitcherBonus,
  pendingAlive,
  PENDING_MAX_ATTEMPTS,
  readSwitcherBonus,
  retryPendingSwitcherBonus,
  switcherBonusSettled,
} from '@/lib/switcherBonus';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('@/lib/backend', () => ({ backend: { functions: { invoke } } }));

const OWNER = 'owner-1';
const OFFLINE = { kind: 'pending', syncing: false, offline: true };
const notEnough = (found: number, extra: Record<string, unknown> = {}) => ({
  data: { granted: false, reason: 'NOT_ENOUGH', found, needed: 20, ...extra },
  error: null,
});

beforeEach(async () => {
  invoke.mockReset();
  await AsyncStorage.clear();
});

describe('readSwitcherBonus', () => {
  it('reads a grant', () => {
    expect(readSwitcherBonus({ granted: true, questions: 20 }, 30)).toEqual({
      kind: 'granted',
      questions: 20,
    });
  });

  it('already granted is final; not eligible and off are not', () => {
    expect(readSwitcherBonus({ granted: false, reason: 'ALREADY_GRANTED' }, 30).kind).toBe('done');
    expect(readSwitcherBonus({ granted: false, reason: 'NOT_ELIGIBLE' }, 30).kind).toBe('none');
    expect(readSwitcherBonus({ granted: false, reason: 'OFF' }, 30).kind).toBe('none');
  });

  it('NOT_ENOUGH stays pending whatever this import’s size: the account counts', () => {
    // 12 already synced + 12 just imported: not "too small", still waiting.
    expect(readSwitcherBonus(notEnough(12).data, 12)).toEqual({
      kind: 'pending',
      syncing: false,
      offline: false,
    });
    // This import alone meets the bar and the server has not seen it all: syncing.
    expect(readSwitcherBonus(notEnough(4).data, 25)).toEqual({
      kind: 'pending',
      syncing: true,
      offline: false,
    });
  });

  it('a date-spread refusal with every entry already there is not "syncing"', () => {
    const answer = notEnough(20, { days: 1, daysNeeded: 5 }).data;
    expect(readSwitcherBonus(answer, 20)).toMatchObject({ kind: 'pending', syncing: false });
  });

  it('anything unknown is pending offline, never a grant', () => {
    expect(readSwitcherBonus(null, 30)).toEqual(OFFLINE);
    expect(readSwitcherBonus({ granted: true }, 30)).toEqual({ kind: 'done' });
  });
});

describe('claimSwitcherBonus', () => {
  it('offline: kept pending, retried later, then settled for good', async () => {
    invoke.mockResolvedValueOnce({ data: null, error: new Error('offline') });
    expect(await claimSwitcherBonus(OWNER, 30)).toEqual(OFFLINE);
    expect(await loadPendingSwitcherBonus(OWNER)).toMatchObject({ attempts: 0, imported: 30 });

    invoke.mockResolvedValueOnce({ data: { granted: true, questions: 20 }, error: null });
    expect(await retryPendingSwitcherBonus(OWNER)).toEqual({ kind: 'granted', questions: 20 });
    expect(await loadPendingSwitcherBonus(OWNER)).toBeNull();
    expect(await switcherBonusSettled(OWNER)).toBe(true);

    // Settled: no more calls, from anywhere.
    expect(await claimSwitcherBonus(OWNER, 30)).toEqual({ kind: 'done' });
    expect(invoke).toHaveBeenCalledTimes(2);
  });

  it('offline tries never use up the retries', async () => {
    invoke.mockResolvedValue({ data: null, error: new Error('offline') });
    await claimSwitcherBonus(OWNER, 30);
    for (let i = 0; i < PENDING_MAX_ATTEMPTS + 3; i += 1) {
      expect(await retryPendingSwitcherBonus(OWNER)).toEqual(OFFLINE);
    }
    expect(await loadPendingSwitcherBonus(OWNER)).toMatchObject({ attempts: 0 });
    invoke.mockResolvedValue({ data: { granted: true, questions: 20 }, error: null });
    expect(await retryPendingSwitcherBonus(OWNER)).toEqual({ kind: 'granted', questions: 20 });
  });

  it('a small import with earlier entries still syncing keeps a retry', async () => {
    invoke.mockResolvedValueOnce(notEnough(12));
    expect((await claimSwitcherBonus(OWNER, 12)).kind).toBe('pending');
    expect(await loadPendingSwitcherBonus(OWNER)).toMatchObject({ attempts: 1 });
    invoke.mockResolvedValueOnce({ data: { granted: true, questions: 20 }, error: null });
    expect(await retryPendingSwitcherBonus(OWNER)).toEqual({ kind: 'granted', questions: 20 });
  });

  it('answered "not enough" retries give up after the limit', async () => {
    invoke.mockResolvedValue(notEnough(5));
    await claimSwitcherBonus(OWNER, 5);
    for (let i = 1; i < PENDING_MAX_ATTEMPTS; i += 1) await retryPendingSwitcherBonus(OWNER);
    expect(await loadPendingSwitcherBonus(OWNER)).toBeNull();
    expect(await retryPendingSwitcherBonus(OWNER)).toBeNull();
    // Not settled: a later import can still ask.
    expect(await switcherBonusSettled(OWNER)).toBe(false);
  });

  it('a thrown network error is pending, not an exception', async () => {
    invoke.mockRejectedValueOnce(new Error('Network request failed'));
    await expect(claimSwitcherBonus(OWNER, 30)).resolves.toEqual(OFFLINE);
  });

  it('shares an identical claim in flight', async () => {
    let release: (value: unknown) => void = () => {};
    invoke.mockReturnValueOnce(new Promise((resolve) => (release = resolve)));
    const first = claimSwitcherBonus(OWNER, 30);
    const second = claimSwitcherBonus(OWNER, 30);
    release({ data: { granted: true, questions: 20 }, error: null });
    expect(await first).toEqual(await second);
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it('a bigger import is asked after a smaller claim in flight, not given its answer', async () => {
    let release: (value: unknown) => void = () => {};
    invoke.mockReturnValueOnce(new Promise((resolve) => (release = resolve)));
    invoke.mockResolvedValueOnce({ data: { granted: true, questions: 20 }, error: null });
    const small = claimSwitcherBonus(OWNER, 0);
    const big = claimSwitcherBonus(OWNER, 30);
    release(notEnough(5));
    expect((await small).kind).toBe('pending');
    expect(await big).toEqual({ kind: 'granted', questions: 20 });
    expect(invoke).toHaveBeenCalledTimes(2);
  });
});

describe('pendingAlive', () => {
  it('gives up after enough attempts or two weeks', () => {
    const now = Date.parse('2026-12-11T00:00:00Z');
    expect(pendingAlive({ since: '2026-12-10T00:00:00Z', attempts: 1, imported: 30 }, now)).toBe(
      true,
    );
    expect(
      pendingAlive(
        { since: '2026-12-10T00:00:00Z', attempts: PENDING_MAX_ATTEMPTS, imported: 30 },
        now,
      ),
    ).toBe(false);
    expect(pendingAlive({ since: '2026-11-20T00:00:00Z', attempts: 1, imported: 30 }, now)).toBe(
      false,
    );
  });
});
