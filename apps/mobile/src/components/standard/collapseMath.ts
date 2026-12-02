/** Pure maths for CollapsingHero, kept apart so a test can run it without Reanimated. */

/** 0 = full hero, 1 = slim bar. With reduced motion there is no in-between. */
export function collapseProgress(
  y: number,
  range: number,
  opts: { locked?: boolean; reduce?: boolean } = {},
): number {
  'worklet';
  if (opts.locked) return 0;
  const p = Math.min(1, Math.max(0, y / Math.max(1, range)));
  return opts.reduce ? (p > 0.5 ? 1 : 0) : p;
}

/**
 * The hero's frame at progress `p`. The box keeps its full height for good, so the
 * list never feels the fold; only the shift (and the opacities) move.
 */
export function heroFrame(
  p: number,
  full: number,
  slimH: number,
): { height: number; translateY: number } {
  'worklet';
  return { height: full, translateY: -p * Math.max(0, full - slimH) };
}

/** Where a scroll that ended at `y` settles: under half way folded returns to full, else slim. */
export function snapOffset(y: number, range: number): number | null {
  'worklet';
  if (range <= 0 || y <= 0 || y >= range) return null;
  return y < range / 2 ? 0 : range;
}
