import { describe, expect, it, vi } from 'vitest';
import { adTimeout } from '../src/lib/adTimeout';

describe('adTimeout', () => {
  it('returns a fulfilled value and clears its deadline', async () => {
    vi.useFakeTimers();
    const work = Promise.resolve('ready');
    await expect(adTimeout(work, 50)).resolves.toBe('ready');
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
  });
  it('converts rejection and expiry to null', async () => {
    await expect(adTimeout(Promise.reject(new Error('offline')))).resolves.toBeNull();
    vi.useFakeTimers();
    const pending = adTimeout(new Promise(() => {}), 10);
    await vi.advanceTimersByTimeAsync(10);
    await expect(pending).resolves.toBeNull();
    vi.useRealTimers();
  });
});
