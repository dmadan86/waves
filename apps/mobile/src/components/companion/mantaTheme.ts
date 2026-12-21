/**
 * The Blue Manta's drawing box and where its parts pivot, in the artwork's own units
 * (docs/design/manta/waves-blue-manta.svg is 760 x 440; the empty top and bottom are cropped).
 */

/** The cropped view: the tail tip is at y 80, the ripples end near 410; the rest is slack. */
export const VIEW = { x: 30, y: 30, w: 700, h: 390 } as const;

/** Fin motion: degrees of turn at the mid-fin, and shear at the tip (it travels further). */
export const FIN = { deg: 7, shear: 0.12 } as const;

/** Pivots read from the artwork's paths: where each moving part meets the body. */
export const PIVOT = {
  finL: [351, 222],
  finR: [465, 226],
  tail: [392, 192],
  body: [403, 280],
  eyeL: [405, 268],
  eyeR: [492, 254],
  smile: [452, 305],
  ground: [403, 382],
} as const;

/** One world unit of body bob, in artwork units (the artwork is about 2.9x the old drawing). */
export const BOB_UNITS = 70;

/** How wide the manta draws: about 60% of the screen on the hero screens, never clipping at 320. */
export function mantaWidth(size: number, windowWidth: number): number {
  const fraction = size >= 120 ? 0.64 : size >= 80 ? 0.58 : 0.45;
  return Math.round(Math.max(120, Math.min(windowWidth - 48, 380, windowWidth * fraction)));
}
