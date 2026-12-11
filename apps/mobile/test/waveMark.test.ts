/**
 * WaveMark's pure helpers: where the shimmer band is, and how white the ink is.
 */
import { describe, expect, it } from 'vitest';

import {
  DOT_END as MARK_DRAWN,
  SWEEP_START,
  bandX,
  sweepAt,
  whiteness,
} from '../src/lib/waveMarkSweep';

describe('the shimmer', () => {
  it('starts after the dot lands and ends with the arrival', () => {
    expect(SWEEP_START).toBeGreaterThan(MARK_DRAWN);
    expect(sweepAt(SWEEP_START)).toBe(0);
    expect(sweepAt(1)).toBe(1);
  });

  it('holds still before and after, and eases in and out', () => {
    expect(sweepAt(0)).toBe(0);
    expect(sweepAt(MARK_DRAWN)).toBe(0);
    const mid = (SWEEP_START + 1) / 2;
    expect(sweepAt(mid)).toBeCloseTo(0.5, 5);
    expect(sweepAt(SWEEP_START + 0.1 * (1 - SWEEP_START))).toBeLessThan(0.1);
  });

  it('moves the band from -30 to 100 geometry units', () => {
    expect(bandX(0)).toBe(-30);
    expect(bandX(1)).toBe(100);
  });

  it('settles the ink pure white by the end, and shows none before', () => {
    expect(whiteness(0)).toBe(0);
    expect(whiteness(1)).toBe(1);
    expect(whiteness(0.5)).toBeGreaterThan(0);
    expect(whiteness(0.5)).toBeLessThan(1);
  });
});
