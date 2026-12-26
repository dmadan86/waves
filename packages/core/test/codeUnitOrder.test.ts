import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { byCodeUnit } from '../src/text/order';

describe('byCodeUnit', () => {
  it('orders exactly as the default sort does', () => {
    fc.assert(
      fc.property(fc.array(fc.string({ unit: 'binary' })), (items) => {
        expect([...items].sort(byCodeUnit)).toEqual([...items].sort());
      }),
    );
  });

  it('is not locale order: upper case sorts before lower, digits before letters', () => {
    expect(['b', 'a', 'B', '10', '9'].sort(byCodeUnit)).toEqual(['10', '9', 'B', 'a', 'b']);
  });

  it('returns 0 only for equal strings', () => {
    expect(byCodeUnit('2026-12-08', '2026-12-08')).toBe(0);
    expect(byCodeUnit('2026-12-08', '2026-12-09')).toBe(-1);
    expect(byCodeUnit('INR', 'AED')).toBe(1);
  });
});
