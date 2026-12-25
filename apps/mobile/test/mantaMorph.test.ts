import { describe, expect, it } from 'vitest';

import { advanceSwim, blinkAmount, MORPH_NAMES, morphFrame } from '../src/lib/voice/mantaMorph';

const sweep = (voice: number, motion = 1) => {
  const out = [];
  for (let p = 0; p < 14; p += 0.07) out.push(morphFrame(p, voice, p * 0.9, motion, 0));
  return out;
};

describe('manta morph weights', () => {
  it('names the seven targets in the asset order', () => {
    expect(MORPH_NAMES).toEqual([
      'FinLeftUp',
      'FinLeftDown',
      'FinRightUp',
      'FinRightDown',
      'TailLeft',
      'TailRight',
      'Blink',
    ]);
    expect(morphFrame(1, 0.5, 0).weights).toHaveLength(7);
  });

  it('never lifts and lowers a fin (or sways the tail both ways) at once, and stays in 0..1', () => {
    for (const voice of [0, 0.3, 1, 9, -2]) {
      for (const f of sweep(voice)) {
        const [lu, ld, ru, rd, tl, tr, blink] = f.weights as [
          number,
          number,
          number,
          number,
          number,
          number,
          number,
        ];
        expect(Math.min(lu, ld)).toBe(0);
        expect(Math.min(ru, rd)).toBe(0);
        expect(Math.min(tl, tr)).toBe(0);
        for (const w of f.weights) {
          expect(w).toBeGreaterThanOrEqual(0);
          expect(w).toBeLessThanOrEqual(1);
        }
        expect(blink).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('has a low smooth baseline at silence and swings far more when loud', () => {
    const peak = (voice: number) => Math.max(...sweep(voice).flatMap((f) => f.weights.slice(0, 4)));
    expect(peak(0)).toBeGreaterThan(0.05);
    expect(peak(0)).toBeLessThanOrEqual(0.15 + 1e-9);
    expect(peak(1)).toBeGreaterThan(peak(0) * 4);
    // No jitter: consecutive frames at silence differ by tiny steps.
    let step = 0;
    const frames = sweep(0);
    for (let i = 1; i < frames.length; i++) {
      step = Math.max(
        step,
        Math.abs((frames[i]!.weights[0] ?? 0) - (frames[i - 1]!.weights[0] ?? 0)),
      );
    }
    expect(step).toBeLessThan(0.02);
  });

  it('calmer moods swing less', () => {
    const peak = (motion: number) =>
      Math.max(...sweep(0.5, motion).flatMap((f) => f.weights.slice(0, 6)));
    expect(peak(0.2)).toBeLessThan(peak(1) * 0.4);
  });

  it('moves the tail with the voice', () => {
    const tail = (voice: number) =>
      Math.max(...sweep(voice).flatMap((f) => [f.weights[4] ?? 0, f.weights[5] ?? 0]));
    expect(tail(1)).toBeGreaterThan(tail(0));
  });

  it('blinks briefly: mostly open, closing to 1 and reopening', () => {
    let shut = 0;
    let max = 0;
    for (let t = 0; t < 20; t += 0.01) {
      const b = blinkAmount(t);
      max = Math.max(max, b);
      if (b > 0.1) shut++;
    }
    expect(max).toBeCloseTo(1, 1);
    expect(shut).toBeGreaterThan(0);
    expect(shut).toBeLessThan(250);
  });

  it('bobs a little, a little more when loud or lifted', () => {
    const f = morphFrame(1, 0, 0, 1, 0);
    expect(Math.abs(f.bobY)).toBeLessThan(0.07);
    expect(morphFrame(0, 1, 0, 1, 0).bobY).toBeGreaterThan(morphFrame(0, 0, 0, 1, 0).bobY);
    expect(morphFrame(0, 0, 0, 1, 1).bobY).toBeGreaterThan(morphFrame(0, 0, 0, 1, 0).bobY);
  });

  it('swims faster when louder, never lurches on a long frame', () => {
    expect(advanceSwim(0, 0.05, 1, 1)).toBeGreaterThan(advanceSwim(0, 0.05, 0, 1));
    expect(advanceSwim(0, 10, 0, 1)).toBeCloseTo(advanceSwim(0, 0.065, 0, 1), 9);
  });
});
