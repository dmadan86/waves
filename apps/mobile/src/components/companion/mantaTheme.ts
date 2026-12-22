/** How wide the manta's view is: the hero screens get the content width, never clipping at 320. */
export function mantaWidth(size: number, windowWidth: number): number {
  // The hero states give the 3D view nearly the full content width (its wingspan fills ~84% of it).
  // Avatar sizes (a row's leading slot) stay their own size: the hero minimum would overflow the row.
  if (size < 64) return Math.round(size * 1.6);
  if (size >= 120) return Math.round(Math.max(120, Math.min(windowWidth - 32, 420)));
  const fraction = size >= 80 ? 0.58 : 0.45;
  return Math.round(Math.max(120, Math.min(windowWidth - 48, 380, windowWidth * fraction)));
}

/** The 3D view's height for a width: wide enough for the wingspan, with the ripples under it. */
export const MANTA_ASPECT = 0.7;
