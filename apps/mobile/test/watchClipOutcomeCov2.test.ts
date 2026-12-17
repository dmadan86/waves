import { describe, it, expect } from 'vitest';
import { clipFailure, captureDay } from '@/lib/watch/voiceClipPure';
describe('watch clip outcome helpers', () => {
  it('retains failure reason and uses the stamped day when present', () => {
    expect(clipFailure('bad').result).toMatchObject({ status: 'error', error: 'bad' });
    expect(captureDay({ on: '2026-12-04' } as never, '2026-12-17')).toBe('2026-12-04');
  });
});
