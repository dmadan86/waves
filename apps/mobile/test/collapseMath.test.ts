import { describe, expect, it } from 'vitest';

import { collapseProgress, heroFrame, snapOffset } from '@/components/standard/collapseMath';

describe('collapseMath', () => {
  it('keeps the hero layout height constant; only the shift depends on scroll', () => {
    const frames = [0, 40, 100, 400].map((y) => heroFrame(collapseProgress(y, 200), 300, 100));
    expect(new Set(frames.map((f) => f.height))).toEqual(new Set([300]));
    expect(frames.map((f) => Math.abs(f.translateY))).toEqual([0, 40, 100, 200]);
  });
  it('jumps at half way with reduced motion and holds full when locked', () => {
    expect(collapseProgress(99, 200, { reduce: true })).toBe(0);
    expect(collapseProgress(101, 200, { reduce: true })).toBe(1);
    expect(collapseProgress(150, 200, { locked: true })).toBe(0);
  });
  it('snaps below 50% to full and above to slim, and leaves the ends alone', () => {
    expect(snapOffset(99, 200)).toBe(0);
    expect(snapOffset(101, 200)).toBe(200);
    expect(snapOffset(0, 200)).toBeNull();
    expect(snapOffset(200, 200)).toBeNull();
    expect(snapOffset(500, 200)).toBeNull();
  });
});
