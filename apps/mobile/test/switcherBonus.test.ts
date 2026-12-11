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

  it('NOT_ENOUGH is sync lag only when the import itself was big enough', () => {
    const answer = { granted: false, reason: 'NOT_ENOUGH', found: 4, needed: 20 };
    expect(readSwitcherBonus(answer, 25)).toEqual({ kind: 'pending', syncing: true });
    expect(readSwitcherBonus(answer, 8)).toEqual({ kind: 'none' });
  });

  it('anything unknown is pending, never a grant', () => {
    expect(readSwitcherBonus(null, 30)).toEqual({ kind: 'pending', syncing: false });
    expect(readSwitcherBonus({ granted: true }, 30)).toEqual({ kind: 'done' });
  });
});

describe('claimSwitcherBonus', () => {
  it('offline: kept pending, retried later, then settled for good', async () => {
    invoke.mockResolvedValueOnce({ data: null, error: new Error('offline') });
    expect(await claimSwitcherBonus(OWNER, 30)).toEqual({ kind: 'pending', syncing: false });
    expect(await loadPendingSwitcherBonus(OWNER)).toMatchObject({ attempts: 1, imported: 30 });

    invoke.mockResolvedValueOnce({ data: { granted: true, questions: 20 }, error: null });
    expect(await retryPendingSwitcherBonus(OWNER)).toEqual({ kind: 'granted', questions: 20 });
    expect(await loadPendingSwitcherBonus(OWNER)).toBeNull();
    expect(await switcherBonusSettled(OWNER)).toBe(true);

    // Settled: no more calls, from anywhere.
    expect(await claimSwitcherBonus(OWNER, 30)).toEqual({ kind: 'done' });
    expect(invoke).toHaveBeenCalledTimes(2);
  });

  it('a too-small import does not settle, so a later import can still ask', async () => {
    invoke.mockResolvedValueOnce({
      data: { granted: false, reason: 'NOT_ENOUGH', found: 5, needed: 20 },
      error: null,
    });
    expect(await claimSwitcherBonus(OWNER, 5)).toEqual({ kind: 'none' });
    expect(await switcherBonusSettled(OWNER)).toBe(false);
    expect(await retryPendingSwitcherBonus(OWNER)).toBeNull();
  });

  it('a thrown network error is pending, not an exception', async () => {
    invoke.mockRejectedValueOnce(new Error('Network request failed'));
    await expect(claimSwitcherBonus(OWNER, 30)).resolves.toEqual({
      kind: 'pending',
      syncing: false,
    });
  });

  it('asks once at a time', async () => {
    let release: (value: unknown) => void = () => {};
    invoke.mockReturnValueOnce(new Promise((resolve) => (release = resolve)));
    const first = claimSwitcherBonus(OWNER, 30);
    const second = claimSwitcherBonus(OWNER, 30);
    release({ data: { granted: true, questions: 20 }, error: null });
    expect(await first).toEqual(await second);
    expect(invoke).toHaveBeenCalledTimes(1);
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
