/** How wide the manta draws: about 60% of the screen on the hero screens, never clipping at 320. */
export function mantaWidth(size: number, windowWidth: number): number {
  const fraction = size >= 120 ? 0.64 : size >= 80 ? 0.58 : 0.45;
  return Math.round(Math.max(120, Math.min(windowWidth - 48, 380, windowWidth * fraction)));
}

/** The 3D view's height for a width: wide enough for the wingspan, with the ripples under it. */
export const MANTA_ASPECT = 0.64;
