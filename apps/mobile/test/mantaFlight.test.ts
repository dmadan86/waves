import { describe, expect, it } from 'vitest';

import { spotTransform } from '../src/lib/voiceEntry/mantaFlight';

describe('spotTransform', () => {
  const base = { w: 200, h: 140 };
  it('keeps the base size and lands its centre on the target centre', () => {
    expect(spotTransform({ x: 100, y: 300, w: 200, h: 140 }, base)).toEqual({
      x: 100,
      y: 300,
      scale: 1,
    });
  });
  it('shrinks onto a small spot around its centre', () => {
    // 70 wide spot at (20,50): centre (55,75); base centre is (100,70).
    expect(spotTransform({ x: 20, y: 50, w: 70, h: 49 }, base)).toEqual({
      x: -45,
      y: 4.5,
      scale: 0.35,
    });
  });
});
