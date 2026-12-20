/**
 * The Blue Manta's motion maths, with no rendering in it: how the microphone's
 * level becomes wing flex, body bob, tail sway, blink and ripples. Every
 * function is a worklet so the same code runs on the UI thread (frame by frame)
 * and in unit tests. All time is in seconds and every output is clamped.
 */

export type MantaMood = 'idle' | 'listening' | 'processing' | 'clarify' | 'success' | 'error';

export const MAX_DT = 0.065;
/** Rates, per second: the level rises quickly and falls slowly. */
export const ATTACK_RATE = 7.5;
export const RELEASE_RATE = 3.5;

export function clamp(x: number, lo = 0, hi = 1): number {
  'worklet';
  return Math.max(lo, Math.min(hi, x));
}

/** A frame's duration in seconds, clamped so a stall never lurches the animation. */
export function frameSeconds(ms: number | null | undefined): number {
  'worklet';
  return clamp((ms ?? 16) / 1000, 0.001, MAX_DT);
}

/** The visual level from a raw RMS, the reference's noise floor and gain. */
export function levelFromRms(rms: number, floor = 0.009, gain = 6.7): number {
  'worklet';
  return clamp((rms - floor) * gain);
}

/** Time-based smoothing: attack faster than release, so a peak is felt and silence eases out. */
export function smoothLevel(previous: number, target: number, dt: number): number {
  'worklet';
  const rate = target > previous ? ATTACK_RATE : RELEASE_RATE;
  const k = 1 - Math.exp(-rate * clamp(dt, 0, MAX_DT));
  return clamp(previous + (target - previous) * k);
}

export interface MoodDrive {
  /** Follow the real microphone level (listening only). */
  mic: boolean;
  /** A fixed level when not following the microphone. */
  level: number;
  /** How much the swimming shows: 1 is normal, near 0 is attentive stillness. */
  motion: number;
  /** A gentle rise, for success. */
  lift: number;
}

export function moodDrive(mood: MantaMood): MoodDrive {
  'worklet';
  switch (mood) {
    case 'listening':
      return { mic: true, level: 0, motion: 1, lift: 0 };
    case 'processing':
      return { mic: false, level: 0.3, motion: 0.8, lift: 0 };
    case 'clarify':
      return { mic: false, level: 0, motion: 0.16, lift: 0 };
    case 'success':
      return { mic: false, level: 0.22, motion: 0.9, lift: 1 };
    case 'error':
      return { mic: false, level: 0, motion: 0.2, lift: 0 };
    default:
      return { mic: false, level: 0, motion: 1, lift: 0 };
  }
}

/** The swimming phase advances faster the louder it is. */
export function advancePhase(phase: number, dt: number, level: number, motion: number): number {
  'worklet';
  return phase + clamp(dt, 0, MAX_DT) * (1.55 + level * 1.35) * (0.25 + 0.75 * clamp(motion));
}

/**
 * Wing flex at `s` (0 at the body, 1 at the tip), in world units, up positive.
 * A wave runs out along the wing (the lag), growing toward the tip.
 */
export function wingFlex(
  s: number,
  phase: number,
  level: number,
  motion: number,
  offset = 0,
): number {
  'worklet';
  const amp = (0.14 + 0.55 * clamp(level)) * clamp(motion);
  return amp * Math.pow(clamp(s), 1.65) * Math.sin(phase + offset - s * 1.7);
}

/** Body bob in world units, up positive. */
export function bodyBob(phase: number, level: number, motion: number): number {
  'worklet';
  return (Math.sin(phase * 0.45) * 0.06 + clamp(level) * 0.065) * clamp(motion, 0.3, 1);
}

/** Tail tip sway, in world units, a beat behind the wings. */
export function tailSway(phase: number, level: number, motion: number): number {
  'worklet';
  return Math.sin(phase - 1.0) * (0.09 + 0.18 * clamp(level)) * clamp(motion);
}

/** 1 open, down to 0.12 for a moment every few seconds. */
export function blinkOpen(clock: number): number {
  'worklet';
  return 1 - 0.88 * Math.pow(Math.max(0, Math.sin(clock * 1.4)), 120);
}

/** One ripple ring: how far it has grown (0..1) and how strong it is. */
export function ripple(
  phase: number,
  level: number,
  index: number,
  count: number,
): { grow: number; alpha: number } {
  'worklet';
  const f = (index / count + phase * 0.145) % 1;
  return { grow: f, alpha: (1 - f) * (0.12 + clamp(level) * 0.25) };
}
