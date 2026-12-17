import { describe, it, expect, vi } from 'vitest';
import { createForegroundPoll } from '@/e2ee/poll';
describe('foreground poll', () => {
  it('starts one poll loop and stops it cleanly', async () => {
    vi.useFakeTimers();
    const poll = vi.fn().mockResolvedValue(1);
    const handle = createForegroundPoll(poll, () => true, 100);
    handle.start();
    handle.start();
    await vi.advanceTimersByTimeAsync(100);
    expect(poll).toHaveBeenCalledTimes(1);
    handle.stop();
    await vi.advanceTimersByTimeAsync(500);
    expect(poll).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});
