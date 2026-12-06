/**
 * The count-up and the stagger, checked as numbers.
 *
 * These are the two ways the motion can be wrong without looking wrong on the
 * screen it runs on: a balance that eases to the wrong figure, or a list whose
 * stagger grows without bound the longer the list is. Both are caught here.
 */

import { describe, expect, it } from 'vitest';

import { format, minorUnitScale, money, type CurrencyCode } from '@waves/core';

import {
  easeOutCubic,
  docTileWidth,
  lerpBig,
  MAX_SAFE_MINOR,
  rollFrame,
  segmentWidth,
  segmentX,
  staggerDelay,
  clampRolled,
} from '@/lib/motionMath';

describe('easeOutCubic', () => {
  it('pins the ends and eases in between', () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    // Ease-out is past halfway at the midpoint — most of the distance early.
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.5);
  });

  it('clamps input outside [0, 1] rather than overshooting', () => {
    expect(easeOutCubic(-1)).toBe(0);
    expect(easeOutCubic(2)).toBe(1);
  });
});

describe('docTileWidth', () => {
  it('leaves about a third of the next tile peeking at the measured width', () => {
    expect(docTileWidth(320, 8, 96, 160)).toBe(130.28571428571428);
    expect(docTileWidth(240, 8, 96, 200)).toBe(96);
  });

  it('clamps narrow and wide containers and handles an unmeasured container', () => {
    expect(docTileWidth(120, 8, 96, 180)).toBe(96);
    expect(docTileWidth(500, 8, 96, 180)).toBe(180);
    expect(docTileWidth(0, 8, 96, 180)).toBe(96);
  });
});

describe('lerpBig', () => {
  it('lands exactly on the target at the end, to the paise', () => {
    // The whole point: a count-up must finish on the real number, not near it.
    expect(lerpBig(0n, 45_000n, 1)).toBe(45_000n);
    expect(lerpBig(0n, 45_000n, 0)).toBe(0n);
  });

  it('rounds to the unit part-way through', () => {
    expect(lerpBig(0n, 100n, 0.5)).toBe(50n);
    expect(lerpBig(0n, 3n, 0.5)).toBe(2n); // Math.round(1.5) === 2
  });

  it('counts down as readily as up', () => {
    expect(lerpBig(1000n, 0n, 0.25)).toBe(750n);
  });

  it('snaps to the ends when progress runs past them', () => {
    expect(lerpBig(0n, 500n, 1.5)).toBe(500n);
    expect(lerpBig(0n, 500n, -0.5)).toBe(0n);
  });
});

describe('staggerDelay', () => {
  it('steps the delay up one row at a time', () => {
    expect(staggerDelay(0)).toBe(0);
    expect(staggerDelay(1)).toBe(55);
    expect(staggerDelay(3)).toBe(165);
  });

  it('caps, so a long list still finishes arriving', () => {
    expect(staggerDelay(8)).toBe(440);
    expect(staggerDelay(50)).toBe(440);
    expect(staggerDelay(8)).toBe(staggerDelay(200));
  });

  it('treats a negative index as the first row', () => {
    expect(staggerDelay(-5)).toBe(0);
  });
});

describe('MAX_SAFE_MINOR', () => {
  it('is the Number safe-integer ceiling, as a bigint', () => {
    expect(MAX_SAFE_MINOR).toBe(9_007_199_254_740_991n);
  });
});

describe('segmentX', () => {
  it('places segment n after n widths and n gaps, inside the inset', () => {
    expect(segmentX(0, 3, 306, 4, 2)).toBe(4);
    expect(segmentX(1, 3, 306, 4, 2)).toBe(4 + (306 - 8 - 4) / 3 + 2);
    expect(segmentWidth(3, 306, 4, 2)).toBe(98);
  });

  it('is safe before the row is measured', () => {
    expect(segmentWidth(3, 0)).toBe(0);
    expect(segmentWidth(0, 300)).toBe(0);
  });
});

describe('rollFrame', () => {
  it('starts on the old figure and lands exactly on the new one, paise and all', () => {
    expect(rollFrame(100_00n, 250_75n, 0, 100n)).toBe(100_00n);
    expect(rollFrame(100_00n, 250_75n, 1, 100n)).toBe(250_75n);
    expect(rollFrame(100_00n, 250_75n, 3, 100n)).toBe(250_75n);
  });

  it('steps in whole units mid-roll, up or down', () => {
    for (const p of [0.1, 0.33, 0.5, 0.9]) {
      expect(rollFrame(0n, 999_99n, p, 100n) % 100n).toBe(0n);
      expect(rollFrame(999_99n, 0n, p, 100n) % 100n).toBe(0n);
    }
  });

  it('counts whole numbers for a plain counter', () => {
    expect(rollFrame(2n, 5n, 0.5)).toBeGreaterThanOrEqual(2n);
    expect(rollFrame(2n, 5n, 0.5)).toBeLessThanOrEqual(5n);
    expect(rollFrame(2n, 5n, 1)).toBe(5n);
  });

  // The caller formats each frame with its own formatter, so the last frame is the
  // real figure as the screen draws it today; mid-roll frames never grow paise.
  it.each([
    ['INR', 'en-IN', 1_23_456_78n],
    ['USD', 'en-US', 98_765_43n],
    ['JPY', 'ja-JP', 1_234_567n],
    ['AED', 'ar-AE', 4_321_00n],
  ])('formats %s (%s) the same as the static figure', (code, locale, target) => {
    const currency = code as CurrencyCode;
    const show = (n: bigint) => format(money(n, currency), { locale, trimZeros: true });
    const unit = minorUnitScale(currency);
    expect(show(rollFrame(0n, target, 1, unit))).toBe(show(target));
    if (unit > 1n) expect(rollFrame(0n, target, 0.5, unit) % unit).toBe(0n);
  });
});

describe('clampRolled', () => {
  it('never shows more than the current total', () => {
    expect(clampRolled(5n, 1n)).toBe(1n);
    expect(clampRolled(1n, 5n)).toBe(1n);
    expect(clampRolled(0n, 0n)).toBe(0n);
  });
});

describe('rollFrame range', () => {
  it('stays within [from, to] in minor units (1.99 to 1.98 never shows 1.00)', () => {
    for (const p of [0.1, 0.5, 0.9, 0.99]) {
      const v = rollFrame(199n, 198n, p, 100n);
      expect(v).toBeGreaterThanOrEqual(198n);
      expect(v).toBeLessThanOrEqual(199n);
    }
  });
});
