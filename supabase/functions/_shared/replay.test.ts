import { describe, expect, it } from 'vitest';

import { replayDiffers } from './replay.ts';

describe('replayDiffers', () => {
  const stored = { amount: 120000, description: 'Dinner' };
  it('lets an identical retry through (bigint arrives as number or string)', () => {
    expect(replayDiffers(stored, { amount: '120000', description: 'Dinner' })).toBe(false);
    expect(
      replayDiffers({ ...stored, amount: '120000' }, { amount: '120000', description: 'Dinner' }),
    ).toBe(false);
  });
  it('flags a reused key with another amount or description', () => {
    expect(replayDiffers(stored, { amount: '999900', description: 'Dinner' })).toBe(true);
    expect(replayDiffers(stored, { amount: '120000', description: 'Lunch' })).toBe(true);
  });
});
