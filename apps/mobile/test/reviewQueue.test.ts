import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createReviewQueue, type ReviewItem } from '../src/lib/reviewQueue';

const item = (entryId: string): ReviewItem => ({ entryId, to: 'approved', version: 1 });
const tick = () => Promise.resolve().then(() => Promise.resolve());

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('createReviewQueue', () => {
  it('sends nothing before the delay, then each item on its own', async () => {
    const send = vi.fn(async (i: ReviewItem) => {
      if (i.entryId === 'b') throw new Error('refused');
    });
    const settled: [string, boolean][] = [];
    const q = createReviewQueue({
      delayMs: 5000,
      send,
      onSettled: (id, error) => settled.push([id, error === undefined]),
    });
    q.add([item('a'), item('b'), item('c')]);
    vi.advanceTimersByTime(4999);
    expect(send).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    await tick();
    expect(send).toHaveBeenCalledTimes(3);
    // The failed row is reported on its own, so only it comes back.
    expect(settled).toEqual([
      ['a', true],
      ['b', false],
      ['c', true],
    ]);
  });

  it('undo cancels every waiting batch, not just the latest', () => {
    const send = vi.fn(async () => undefined);
    const q = createReviewQueue({ delayMs: 5000, send, onSettled: () => {} });
    q.add([item('a')]);
    q.add([item('b')]);
    expect(q.undoAll()).toEqual(['a', 'b']);
    vi.advanceTimersByTime(10_000);
    expect(send).not.toHaveBeenCalled();
    expect(q.waiting()).toEqual([]);
  });

  it('flush sends what is waiting at once, and persists the shrinking list', () => {
    const send = vi.fn(async () => undefined);
    const saved: string[][] = [];
    const q = createReviewQueue({
      delayMs: 5000,
      send,
      onSettled: () => {},
      persist: (w) => saved.push(w.map((i) => i.entryId)),
    });
    q.add([item('a')]);
    q.flush();
    expect(send).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(10_000);
    expect(send).toHaveBeenCalledTimes(1);
    expect(saved).toEqual([['a'], []]);
  });
});
