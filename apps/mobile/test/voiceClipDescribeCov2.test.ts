import { describe, it, expect } from 'vitest';
import { describeCaptures } from '@/lib/watch/voiceClipPure';
describe('watch capture description', () => {
  it('joins multiple amounts and omits an empty note', () => {
    const s = describeCaptures(
      [
        { amountMinor: 100n, currency: 'INR', note: '' },
        { amountMinor: 200n, currency: 'INR', note: 'x' },
      ],
      'en',
    );
    expect(s).toContain('+');
    expect(s).not.toContain(' · ');
  });
});
