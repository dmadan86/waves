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
  /** Small only: a tilt about the long axis (radians). */
  roll: number;
  /** Big only: spin about the long axis, nose pitch, sideways drift (world units) and scale. */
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
 * One cheer frame at `t` seconds in; STILL before and after. A small cheer hops and tilts. A big
 * one (a save, a payment) flies like a stunt plane: a short dip, a steep climb toward the top of
 * the view spinning twice about its own long axis, then a glide back down as the spin slows to a
 * stop. Units are the model's (its half wingspan is about 0.58).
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
  const dip = ease(u / 0.14) * (1 - ease((u - 0.14) / 0.18));
  const climb = ease((u - 0.14) / 0.42);
  const fall = ease((u - 0.56) / 0.44);
  const up = climb * (1 - fall);
  return {
    hop: -0.22 * dip + 0.5 * up,
    flap: 0.3 + 0.6 * env,
    roll: 0,
    // Two full barrel rolls; ease-out, so the spin slows and stops before it lands.
    bank: 4 * Math.PI * ease((u - 0.16) / 0.56),
    pitch: -0.3 * dip + 0.75 * up,
    shift: 0.14 * Math.sin(Math.PI * climb) * (1 - fall),
    scale: 1 - 0.22 * up,
  };
}

export interface MoodPose {
  /** Turn about the vertical axis (looking left and right), radians. */
  yaw: number;
  /** Tilt about the long axis (a head tilt), radians. */
  roll: number;
  /** Nose up (+) or down (-), radians. */
  pitch: number;
  /** Extra height, world units (negative sinks). */
  rise: number;
}

/**
 * Body language per mood, like a voice assistant's orb: the manta has no face to move, so each
 * mood reads through its posture. Thinking looks slowly around, a question tilts its head and
 * nods, happy bounces and waggles, an error droops and shakes its head. `clock` is seconds.
 */
export function moodPose(mood: MantaMood, clock: number): MoodPose {
  'worklet';
  const s = Math.sin;
  switch (mood) {
    case 'listening':
      return { yaw: 0, roll: 0.04 * s(clock * 0.8), pitch: 0.12, rise: 0.04 };
    case 'processing':
      return {
        yaw: 0.34 * s(clock * 0.9),
        roll: 0.12 * s(clock * 0.9 + 1.1),
        pitch: 0.05 + 0.05 * s(clock * 1.8),
        rise: 0.03 * s(clock * 1.8),
      };
    case 'clarify':
      return { yaw: 0.1, roll: 0.24, pitch: 0.06 + 0.07 * s(clock * 2.6), rise: 0 };
    case 'success':
      return {
        yaw: 0,
        roll: 0.14 * s(clock * 6.4),
        pitch: 0.12,
        rise: 0.14 * Math.abs(s(clock * 3.2)),
      };
    case 'error':
      return { yaw: 0.14 * s(clock * 2.2), roll: 0, pitch: -0.22, rise: -0.12 };
    default:
      return { yaw: 0.07 * s(clock * 0.5), roll: 0.03 * s(clock * 0.7), pitch: 0, rise: 0 };
  }
}
