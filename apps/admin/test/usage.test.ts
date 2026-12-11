import { describe, expect, it } from 'vitest';

import { shareOf } from '../src/lib/usage';

describe('shareOf', () => {
  it('is a whole-number percent of the total', () => {
    expect(shareOf(1, 3)).toBe(33);
    expect(shareOf(5, 5)).toBe(100);
    expect(shareOf(Number('7'), 0)).toBe(0);
  });
});
