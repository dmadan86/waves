import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createReviewQueue, parseWaiting, type ReviewItem } from '../src/lib/company/reviewQueue';

const item = (id: string): ReviewItem => ({ entryId: id, to: 'approved', version: 1 });

describe('review queue', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('sends after the delay', () => {
    const send = vi.fn().mockResolvedValue(undefined);
    const q = createReviewQueue({ delayMs: 5000, send, onSettled: () => undefined });
    q.add([item('a'), item('b')]);
    vi.advanceTimersByTime(4999);
    expect(send).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('undo cancels everything waiting and sends nothing', () => {
    const send = vi.fn().mockResolvedValue(undefined);
    const q = createReviewQueue({ delayMs: 5000, send, onSettled: () => undefined });
    q.add([item('a')]);
    q.add([item('b')]);
    expect(q.undoAll()).toEqual(['a', 'b']);
    vi.advanceTimersByTime(10000);
    expect(send).not.toHaveBeenCalled();
  });

  it('flush sends at once and reports failures', async () => {
    const onSettled = vi.fn();
    const q = createReviewQueue({
      delayMs: 5000,
      send: () => Promise.reject(new Error('no')),
      onSettled,
    });
    q.add([item('a')]);
    q.flush();
    await vi.advanceTimersByTimeAsync(0);
    expect(onSettled).toHaveBeenCalledWith('a', expect.any(Error));
  });

  it('parseWaiting drops malformed rows', () => {
    expect(
      parseWaiting('[{"entryId":"x","to":"rejected","version":2},{"to":"approved"}]'),
    ).toHaveLength(1);
    expect(parseWaiting('nope')).toEqual([]);
  });
});
