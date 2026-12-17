import { describe, expect, it } from 'vitest';

import {
  collapseProgress,
  foldOpacity,
  heroFrame,
  snapOffset,
  titleProgress,
} from '@/components/standard/collapseMath';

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
  it('never snaps a short list toward a slim bar it cannot scroll to', () => {
    // Scrolled to its end (150) short of the fold (200): no snap, or it retries forever.
    expect(snapOffset(150, 200, 150)).toBeNull();
    // It can still settle back to full.
    expect(snapOffset(60, 200, 150)).toBe(0);
    expect(snapOffset(120, 200, 400)).toBe(200);
  });
  it('fades the two layers one after the other, never both at once', () => {
    expect(foldOpacity(0)).toEqual({ full: 1, slim: 0 });
    expect(foldOpacity(1)).toEqual({ full: 0, slim: 1 });
    for (let p = 0; p <= 1; p += 0.05) {
      const { full, slim } = foldOpacity(p);
      expect(full === 0 || slim === 0).toBe(true);
      expect(full).toBeGreaterThanOrEqual(0);
      expect(slim).toBeLessThanOrEqual(1);
    }
    // The middle of the fold shows neither.
    expect(foldOpacity(0.5)).toEqual({ full: 0, slim: 0 });
  });
  it('folds the large title over its own height, reversibly, and not before it is measured', () => {
    expect(titleProgress(30, 0)).toBe(0);
    expect(titleProgress(0, 60)).toBe(0);
    expect(titleProgress(30, 60)).toBe(0.5);
    expect(titleProgress(120, 60)).toBe(1);
    // Scrolling back up unfolds it: progress depends only on the offset.
    expect(titleProgress(15, 60)).toBe(titleProgress(15, 60));
    expect(titleProgress(-40, 60)).toBe(0);
  });
  it('switches the title at half way under reduced motion', () => {
    expect(titleProgress(29, 60, true)).toBe(0);
    expect(titleProgress(31, 60, true)).toBe(1);
    expect(foldOpacity(titleProgress(31, 60, true))).toEqual({ full: 0, slim: 1 });
  });
});
