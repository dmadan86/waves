import { describe, expect, it } from 'vitest';

import { toMinor } from '../src/lib/voice/voicePlan';

describe('voicePlan.toMinor', () => {
  it('scales by the currency and rejects junk', () => {
    expect(toMinor('80', 'INR')).toBe(8000n);
    expect(toMinor('3000', 'JPY')).toBe(3000n);
    expect(toMinor('abc', 'INR')).toBeNull();
    expect(toMinor('0', 'INR')).toBeNull();
  });
});
