import { describe, expect, it } from 'vitest';
import { amountMinWidth } from '@waves/ui';

describe('amountMinWidth', () => {
  it('leaves room for every digit, so 1200 never reads as 200 on iOS', () => {
    // A 44pt bold tabular digit measured 28.7pt wide on an iPhone.
    expect(amountMinWidth(4, 44, 1)).toBeGreaterThanOrEqual(4 * 28.7);
  });

  it('follows the text size up to the field cap', () => {
    expect(amountMinWidth(4, 44, 1.4)).toBeGreaterThan(amountMinWidth(4, 44, 1));
    expect(amountMinWidth(4, 44, 3)).toBe(amountMinWidth(4, 44, 1.4));
  });
});
