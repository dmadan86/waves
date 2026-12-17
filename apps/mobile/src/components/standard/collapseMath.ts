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

/**
 * The two layers' opacities at progress `p`. Sequential, never both at once: the
 * full header's words are gone by 45% of the fold and the slim bar's arrive after
 * 55%, so nothing ghosts through the middle. Shared by the photo hero and the
 * plain large-title header so every folding screen fades the same way.
 */
export function foldOpacity(p: number): { full: number; slim: number } {
  'worklet';
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  // In percent, so the ends land exactly on 0 and 1.
  const pct = p * 100;
  return { full: 1 - clamp(pct / 45), slim: clamp((pct - 55) / 45) };
}

/**
 * The plain large-title fold: how far the large title has gone under the bar. Before
 * the title has measured itself (`range` 0) there is nothing to fold, so the bar keeps
 * showing nothing and the large title shows in full.
 */
export function titleProgress(y: number, range: number, reduce = false): number {
  'worklet';
  if (range <= 0) return 0;
  return collapseProgress(y, range, { reduce });
}

/**
 * Where a scroll that ended at `y` settles: under half way folded returns to full, else slim.
 * `maxOffset` is how far the list can scroll at all. A list too short to fold the hero
 * all the way is left where it stopped: snapping it toward a slim bar it cannot reach
 * ended short, asked again, and kept the list scrolling, so every tap only stopped it.
 */
export function snapOffset(y: number, range: number, maxOffset = Infinity): number | null {
  'worklet';
  if (range <= 0 || y <= 0 || y >= range) return null;
  const to = y < range / 2 ? 0 : range;
  if (to > maxOffset + 1) return null;
  return to;
}
