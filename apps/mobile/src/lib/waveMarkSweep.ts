/**
 * The launch mark's timing and shimmer arithmetic, with no React Native in it
 * so it can be unit-tested. `WaveMark` draws from these; `AnimatedSplash`
 * plays `progress` over `MARK_MS`.
 */

/** How long the whole arrival takes, ms; `AnimatedSplash` plays `progress` over
    this. Every beat below is in ms and converted to a fraction of it. */
export const MARK_MS = 1050;
const SWEEP_MS = 500;
export const DRAW_END = 340 / MARK_MS;
/** The dot leaves the pen just before the stroke finishes ('pop from the pen', GEOM.dotPop). */
export const DOT_START = 315 / MARK_MS;
export const DOT_END = 505 / MARK_MS;

/** The shimmer ends with the arrival; a short beat after the dot lands. */
export const SWEEP_START = 1 - SWEEP_MS / MARK_MS;

/** The band, in the mark's 72-unit geometry: its left edge travels from
    `BAND_FROM` to `BAND_TO` (clear of the ink at both ends), 16 wide, leaning 18 degrees. */
export const BAND_FROM = -30;
export const BAND_TO = 100;
export const BAND_W = 16;
export const BAND_TILT = 18;

/** Eased 0..1 position of the sweep at `progress` (in-out cubic, 500ms). */
export function sweepAt(progress: number): number {
  'worklet';
  const f = Math.min(1, Math.max(0, (progress - SWEEP_START) / (1 - SWEEP_START)));
  return f < 0.5 ? 4 * f ** 3 : 1 - (-2 * f + 2) ** 3 / 2;
}

/** The band's left edge, in geometry units, for a sweep position. */
export function bandX(sweep: number): number {
  'worklet';
  return BAND_FROM + (BAND_TO - BAND_FROM) * sweep;
}

/** How much of the final white shows: it follows the band across the ink
    (x 10..63 of the 72 units) and is whole once the band has passed. */
export function whiteness(sweep: number): number {
  'worklet';
  return Math.min(1, Math.max(0, (sweep - 0.3) / 0.45));
}
