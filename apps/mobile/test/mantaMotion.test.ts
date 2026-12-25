import { describe, expect, it } from 'vitest';

import {
  moodPose,
  advancePhase,
  ATTACK_RATE,
  blinkOpen,
  bodyBob,
  levelFromRms,
  MAX_DT,
  moodDrive,
  RELEASE_RATE,
  ripple,
  smoothLevel,
  tailSway,
  wingFlex,
  cheerFrame,
  CHEER_SECONDS,
} from '../src/lib/voice/mantaMotion';

const settle = (from: number, to: number, seconds: number): number => {
  let v = from;
  for (let t = 0; t < seconds; t += 1 / 60) v = smoothLevel(v, to, 1 / 60);
  return v;
};

describe('amplitude to motion', () => {
  it('reads silence as zero and clamps loud input', () => {
    expect(levelFromRms(0)).toBe(0);
    expect(levelFromRms(0.005)).toBe(0);
    expect(levelFromRms(5)).toBe(1);
    expect(levelFromRms(0.08)).toBeGreaterThan(0.3);
  });

  it('rises faster than it falls', () => {
    expect(ATTACK_RATE).toBeGreaterThan(RELEASE_RATE);
    const up = smoothLevel(0, 1, 0.1);
    const down = 1 - smoothLevel(1, 0, 0.1);
    expect(up).toBeGreaterThan(down);
  });

  it('eases to calm on silence instead of snapping, and reaches a peak within a moment', () => {
    expect(smoothLevel(1, 0, 1 / 60)).toBeGreaterThan(0.9);
    expect(settle(1, 0, 3)).toBeLessThan(0.01);
    expect(settle(0, 1, 1)).toBeGreaterThan(0.99);
  });

  it('is time based: the same seconds give the same level at any frame rate', () => {
    const at = (fps: number) => {
      let v = 0;
      for (let i = 0; i < fps / 2; i++) v = smoothLevel(v, 1, 1 / fps);
      return v;
    };
    expect(Math.abs(at(30) - at(60))).toBeLessThan(0.005);
  });

  it('clamps a stalled frame', () => {
    expect(smoothLevel(0, 1, 10)).toBeCloseTo(smoothLevel(0, 1, MAX_DT), 6);
    expect(advancePhase(0, 10, 0, 1)).toBeCloseTo(advancePhase(0, MAX_DT, 0, 1), 6);
  });

  it('bends the wing tips more as it gets louder, never past the clamp', () => {
    const peak = (level: number) => {
      let m = 0;
      for (let p = 0; p < 7; p += 0.05) m = Math.max(m, Math.abs(wingFlex(1, p, level, 1)));
      return m;
    };
    const quiet = peak(0);
    const mid = peak(0.5);
    const loud = peak(1);
    expect(quiet).toBeGreaterThan(0);
    expect(mid).toBeGreaterThan(quiet);
    expect(loud).toBeGreaterThan(mid);
    expect(loud).toBeLessThanOrEqual(1.05 + 1e-9);
    // A loud word sweeps at least four times as far as a murmur.
    expect(loud).toBeGreaterThan(quiet * 4);
    expect(peak(7)).toBeCloseTo(loud, 9);
  });

  it('flexes nothing at the body and most at the tip', () => {
    expect(wingFlex(0, 1, 1, 1)).toBe(0);
    let tip = 0;
    let mid = 0;
    for (let p = 0; p < 7; p += 0.05) {
      tip = Math.max(tip, Math.abs(wingFlex(1, p, 0.6, 1)));
      mid = Math.max(mid, Math.abs(wingFlex(0.5, p, 0.6, 1)));
    }
    expect(tip).toBeGreaterThan(mid);
  });

  it('swims faster when louder and barely moves when attentive', () => {
    expect(advancePhase(0, 0.1, 1, 1)).toBeGreaterThan(advancePhase(0, 0.1, 0, 1));
    expect(advancePhase(0, 0.1, 0, 0.1)).toBeLessThan(advancePhase(0, 0.1, 0, 1));
    expect(Math.abs(wingFlex(1, 1.3, 0.5, 0.1))).toBeLessThan(Math.abs(wingFlex(1, 1.3, 0.5, 1)));
  });

  it('keeps bob and tail sway small and bounded', () => {
    for (let p = 0; p < 20; p += 0.3) {
      expect(Math.abs(bodyBob(p, 1, 1))).toBeLessThanOrEqual(0.125 + 1e-9);
      expect(Math.abs(tailSway(p, 1, 1))).toBeLessThanOrEqual(0.32 + 1e-9);
    }
  });

  it('blinks briefly and is mostly open', () => {
    let closed = 0;
    let min = 1;
    for (let t = 0; t < 20; t += 0.01) {
      const o = blinkOpen(t);
      min = Math.min(min, o);
      if (o < 0.9) closed++;
    }
    expect(min).toBeCloseTo(0.12, 1);
    expect(closed).toBeLessThan(200);
    expect(closed).toBeGreaterThan(0);
  });

  it('ripples grow and fade, stronger when louder', () => {
    const quiet = ripple(0, 0, 0, 3);
    const loud = ripple(0, 1, 0, 3);
    expect(loud.alpha).toBeGreaterThan(quiet.alpha);
    for (let p = 0; p < 30; p += 0.7) {
      const r = ripple(p, 0.5, 1, 3);
      expect(r.grow).toBeGreaterThanOrEqual(0);
      expect(r.grow).toBeLessThan(1);
      expect(r.alpha).toBeGreaterThanOrEqual(0);
    }
  });

  it('only listening follows the microphone', () => {
    expect(moodDrive('listening').mic).toBe(true);
    for (const m of ['idle', 'processing', 'clarify', 'success', 'error'] as const)
      expect(moodDrive(m).mic).toBe(false);
    expect(moodDrive('clarify').motion).toBeLessThan(moodDrive('processing').motion);
    expect(moodDrive('success').lift).toBe(1);
  });
});

describe('cheerFrame', () => {
  it('is still before, after and at the ends', () => {
    for (const big of [false, true]) {
      const dur = big ? CHEER_SECONDS.big : CHEER_SECONDS.small;
      for (const t of [-1, 0, dur, dur + 1])
        expect(cheerFrame(t, big)).toMatchObject({ hop: 0, flap: 0, roll: 0, scale: 1 });
    }
  });
  it('hops highest mid-way; a save dips, climbs spinning, and lands still', () => {
    expect(cheerFrame(CHEER_SECONDS.small / 2, false).hop).toBeCloseTo(0.16);
    const big = (u: number) => cheerFrame(CHEER_SECONDS.big * u, true);
    expect(big(0.14).hop).toBeLessThan(-0.15); // the dip
    expect(big(0.56).hop).toBeGreaterThan(0.4); // the climb, nose up
    expect(big(0.56).pitch).toBeGreaterThan(0.5);
    // Spin has stopped (two whole rolls) well before it lands, at rest and full size.
    expect(big(0.75).bank).toBeCloseTo(4 * Math.PI, 3);
    const end = big(0.999);
    expect(end.bank).toBeCloseTo(4 * Math.PI, 3);
    expect(end.hop).toBeCloseTo(0, 2);
    expect(end.pitch).toBeCloseTo(0, 2);
    expect(end.scale).toBeCloseTo(1, 2);
  });
});

describe('moodPose', () => {
  it('gives each mood its own posture', () => {
    const at = (m: Parameters<typeof moodPose>[0]) => moodPose(m, 0.4);
    expect(at('error').pitch).toBeLessThan(0);
    expect(at('error').rise).toBeLessThan(0);
    expect(at('clarify').roll).toBeGreaterThan(0.2);
    expect(at('listening').pitch).toBeGreaterThan(0);
    // happy bounces: never below rest, and up at some point
    const lifts = [0.1, 0.3, 0.5].map((c) => moodPose('success', c).rise);
    expect(Math.min(...lifts)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...lifts)).toBeGreaterThan(0.08);
    // thinking looks around: yaw swings both ways
    expect(moodPose('processing', 1.7).yaw).toBeGreaterThan(0.2);
    expect(moodPose('processing', 5.2).yaw).toBeLessThan(-0.2);
  });
});
