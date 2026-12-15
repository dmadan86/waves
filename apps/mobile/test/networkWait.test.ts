import { describe, expect, it } from 'vitest';

import { isWaitingForNetwork } from '@/lib/networkWait';

describe('isWaitingForNetwork', () => {
  it('is true only when the phone cannot send', () => {
    expect(isWaitingForNetwork('offline')).toBe(true);
    expect(isWaitingForNetwork('metered')).toBe(true);
    expect(isWaitingForNetwork('syncing')).toBe(false);
    expect(isWaitingForNetwork('idle')).toBe(false);
  });
});
