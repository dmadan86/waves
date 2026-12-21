/**
 * The 3D manta's animation maths: from the swim phase, the (smoothed) voice level and a
 * mood's motion strength to the seven morph-target weights and the body's lift. No
 * rendering and no three.js in here, so it is unit-tested. The shapes are the supplied
 * GLB's (docs/design/manta/IMPLEMENT_WITH_CLAUDE.md): a fin lifts or lowers, never both.
 */

import { blinkOpen, clamp, MAX_DT } from './mantaMotion';

/** The GLB's morph targets, in the order the asset exports them (mesh.extras.targetNames). */
export const MORPH_NAMES = [
  'FinLeftUp',
  'FinLeftDown',
  'FinRightUp',
  'FinRightDown',
  'TailLeft',
  'TailRight',
  'Blink',
] as const;
export type MorphName = (typeof MORPH_NAMES)[number];

export interface MorphFrame {
  /** One weight per MORPH_NAMES entry, each 0..1. */
  weights: number[];
  /** Added to the mesh's resting y. */
  bobY: number;
}

/** The swim phase moves faster the louder it is; `motion` (0..1) calms it for quiet moods. */
export function advanceSwim(phase: number, dt: number, voice: number, motion: number): number {
  return phase + clamp(dt, 0, MAX_DT) * (1.6 + 1.25 * clamp(voice)) * (0.25 + 0.75 * clamp(motion));
}

/** 0 open .. 1 shut: the short, smooth close and reopen of the blink. */
export function blinkAmount(clock: number): number {
  return clamp((1 - blinkOpen(clock)) / 0.88);
}

/**
 * The weights for one frame. At silence there is a low, smooth baseline (no jitter);
 * `motion` scales every swing so processing, clarify and error stay calmer than listening.
 */
export function morphFrame(
  phase: number,
  voiceLevel: number,
  clock: number,
  motion = 1,
  lift = 0,
): MorphFrame {
  const voice = clamp(voiceLevel);
  const m = clamp(motion);
  const strength = (0.15 + 0.6 * voice) * m;
  const left = strength * Math.sin(phase);
  const right = strength * Math.sin(phase - 0.13);
  const tail = (0.08 + 0.3 * voice) * m * Math.sin(phase - 0.55);
  return {
    weights: [
      clamp(Math.max(0, left)),
      clamp(Math.max(0, -left)),
      clamp(Math.max(0, right)),
      clamp(Math.max(0, -right)),
      clamp(Math.max(0, -tail)),
      clamp(Math.max(0, tail)),
      blinkAmount(clock),
    ],
    bobY: (0.035 * Math.sin(phase * 0.5) + 0.025 * voice) * Math.max(0.3, m) + 0.05 * clamp(lift),
  };
}
