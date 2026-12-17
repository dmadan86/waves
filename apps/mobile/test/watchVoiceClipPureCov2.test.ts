import { describe, it, expect, vi } from 'vitest';
import { describeCaptures, parseWatchClip, withTimeout } from '@/lib/watch/voiceClipPure';
describe('watch clip decisions', () => {
  it('rejects malformed watch events and formats capture summaries', () => {
    expect(parseWatchClip(null)).toBeNull();
    expect(parseWatchClip({ uri: '' })).toBeNull();
    expect(describeCaptures([], 'en')).toBe('');
    expect(describeCaptures([{ amountMinor: 500n, currency: 'INR', note: 'Tea' }], 'en')).toContain(
      'Tea',
    );
  });
  it('uses a fallback when work exceeds the timeout', async () => {
    vi.useFakeTimers();
    const result = withTimeout(new Promise<string>(() => {}), 10, 'fallback');
    await vi.advanceTimersByTimeAsync(10);
    await expect(result).resolves.toBe('fallback');
    vi.useRealTimers();
  });
});
