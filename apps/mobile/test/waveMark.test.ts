/** WaveMark's pure helpers: where the shimmer band is, and the dot's glint. */
import { describe, expect, it } from 'vitest';

import { BAND_W, SWEEP_MS, bandX, glintAt, sweepAt } from '../src/lib/waveMarkSweep';

describe('the shimmer', () => {
  it('is one 600-700ms sweep', () => {
    expect(SWEEP_MS).toBeGreaterThanOrEqual(600);
    expect(SWEEP_MS).toBeLessThanOrEqual(700);
  });

  it('runs from 0 to 1 and eases in and out', () => {
    expect(sweepAt(0)).toBe(0);
    expect(sweepAt(1)).toBe(1);
    expect(sweepAt(0.5)).toBeCloseTo(0.5, 5);
    expect(sweepAt(0.1)).toBeLessThan(0.1);
    expect(sweepAt(0.9)).toBeGreaterThan(0.9);
  });

  it('moves the band from -30 to 100 geometry units', () => {
    expect(bandX(0)).toBe(-30);
    expect(bandX(1)).toBe(100);
  });

  it('glints a point only while the band is on it', () => {
    expect(glintAt(0, 50)).toBe(0);
    expect(glintAt(1, 50)).toBe(0);
    const s = (50 - BAND_W / 2 + 30) / 130;
    expect(glintAt(s, 50)).toBeCloseTo(1, 5);
  });
});
