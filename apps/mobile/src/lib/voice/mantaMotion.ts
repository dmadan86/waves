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
  return phase + clamp(dt, 0, MAX_DT) * (1.5 + level * 2.6) * (0.25 + 0.75 * clamp(motion));
}

/**
 * Wing flex at `s` (0 at the body, 1 at the tip), in world units, up positive.
 * Two waves run out along the wing at different speeds, so each part of the fin
 * bends on its own beat instead of the whole wing hinging; the response to the
 * level is wide (a murmur barely ripples it, a loud word sweeps it).
 */
export function wingFlex(
  s: number,
  phase: number,
  level: number,
  motion: number,
  offset = 0,
): number {
  'worklet';
  const amp = (0.12 + 0.92 * clamp(level)) * clamp(motion);
  const k = Math.pow(clamp(s), 1.5);
  const wave =
    Math.sin(phase + offset - s * 1.9) + 0.38 * Math.sin(phase * 2.1 + offset * 1.3 - s * 3.4);
  return (amp * k * wave) / 1.38;
}

/** Body bob in world units, up positive. */
export function bodyBob(phase: number, level: number, motion: number): number {
  'worklet';
  return (Math.sin(phase * 0.45) * 0.06 + clamp(level) * 0.065) * clamp(motion, 0.3, 1);
}

/**
 * Tail sway, in world units, a beat behind the wings. `lag` shifts it along the tail,
 * so two calls (the middle and the tip) make an S that travels toward the tip.
 */
export function tailSway(phase: number, level: number, motion: number, lag = 0): number {
  'worklet';
  return Math.sin(phase - 1.0 - lag) * (0.1 + 0.22 * clamp(level)) * clamp(motion);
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
  return { grow: f, alpha: (1 - f) * (0.14 + clamp(level) * 0.7) };
}

/** How long a cheer lasts (seconds): a quick hop for a new entry, a barrel roll for a save. */
export const CHEER_SECONDS = { small: 0.7, big: 2.85 } as const;

export interface CheerFrame {
  /** Extra height, world units (the model's half wingspan is 2.65). */
  hop: number;
  /** Extra wing flap, 0..1, added to the voice level. */
  flap: number;
  /** Small: a tilt about the long axis. Big: the turn about the vertical axis (radians). */
  roll: number;
  /** Big only: bank about the long axis, nose pitch, sideways drift (world units) and scale. */
  bank: number;
  pitch: number;
  shift: number;
  scale: number;
}

const STILL: CheerFrame = { hop: 0, flap: 0, roll: 0, bank: 0, pitch: 0, shift: 0, scale: 1 };
const ease = (x: number): number => {
  'worklet';
  const c = clamp(x);
  return c * c * (3 - 2 * c);
};

/**
 * One cheer frame at `t` seconds in; STILL before and after. A small cheer hops and tilts; a big
 * one (a save) rises from below the view, turns once with a bank and settles (the owner's
 * Manta_Voice_Experience prototype, its screen units converted at 0.325 per world unit).
 */
export function cheerFrame(t: number, big: boolean): CheerFrame {
  'worklet';
  const dur = big ? CHEER_SECONDS.big : CHEER_SECONDS.small;
  if (!(t > 0 && t < dur)) return STILL;
  const u = t / dur;
  const env = Math.sin(Math.PI * u);
  if (!big)
    return {
      ...STILL,
      hop: 0.16 * env,
      flap: 0.8 * env,
      roll: 0.22 * Math.sin(2 * Math.PI * u) * env,
    };
  const rise = ease(u / 0.74);
  const turn = ease((u - 0.06) / 0.84);
  const settle = ease((u - 0.74) / 0.26);
  const lift = -1.03 + (0.43 + 1.03) * rise - 0.34 * settle; // ends at 0.09, the resting lift
  return {
    hop: (lift - 0.09) / 0.325,
    flap: 0.3 + 0.5 * env,
    roll: 2 * Math.PI * turn,
    bank: 0.43 * Math.sin(2 * Math.PI * turn) * (1 - settle),
    pitch: 0.22 * env,
    shift: (0.24 * Math.sin(2 * Math.PI * turn) * env) / 0.325,
    scale: 0.76 + 0.24 * rise,
  };
}
