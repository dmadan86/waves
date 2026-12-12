/**
 * The launch mark's shimmer arithmetic, with no React Native in it so it can
 * be unit-tested. `WaveMark` draws from these; `AnimatedSplash` plays `progress`
 * (0 to 1, linear) over `SWEEP_MS`.
 */

/** One sweep of light through the mark, ms. */
export const SWEEP_MS = 650;

/** The band, in the mark's 72-unit geometry: its left edge travels from
    `BAND_FROM` to `BAND_TO` (clear of the ink at both ends), 16 wide, leaning 18 degrees. */
export const BAND_FROM = -30;
export const BAND_TO = 100;
export const BAND_W = 16;
export const BAND_TILT = 18;

/** Eased 0..1 position of the sweep at linear `progress` (in-out cubic). */
export function sweepAt(progress: number): number {
  'worklet';
  const f = Math.min(1, Math.max(0, progress));
  return f < 0.5 ? 4 * f ** 3 : 1 - (-2 * f + 2) ** 3 / 2;
}

/** The band's left edge, in geometry units, for a sweep position. */
export function bandX(sweep: number): number {
  'worklet';
  return BAND_FROM + (BAND_TO - BAND_FROM) * sweep;
}

/** 0..1 glint on a point at `x` (in the band's own frame) as the band's centre passes it. */
export function glintAt(sweep: number, x: number): number {
  'worklet';
  return Math.max(0, 1 - Math.abs(bandX(sweep) + BAND_W / 2 - x) / BAND_W);
}
