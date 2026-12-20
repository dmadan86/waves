/**
 * The Blue Manta's colours and geometry, in one place. Change a colour or a
 * shape here and nothing in the voice logic moves. The drawing is in a
 * 240 x 170 box, the manta seen three-quarters from the front.
 */

export const MANTA = {
  // The reference blue (#0A66C2) with its light and shade.
  blue: '#0A66C2',
  blueLight: '#2A86E0',
  /** The lit dome, top centre. */
  dome: '#7CC0F7',
  blueDark: '#04437F',
  blueDeep: '#053E7C',
  tail: '#0A5BA8',
  finBlue: '#1673D0',
  finTip: '#8CC8F8',
  /** The thin lighter rim along the leading edge. */
  rim: '#7CC0F7',
  /** The ice-blue / ivory underside, a sliver under the head. */
  ice: '#CFE6FB',
  eye: '#0A1D3A',
  eyeShine: '#FFFFFF',
  eyeGlint: '#8EC2F2',
  ripple: '#2F8FFF',
} as const;

export const BOX = { w: 240, h: 170 } as const;

/** Wing tips at rest (they lift and taper) and how many pixels one world unit of flex moves them. */
export const WING = {
  leftTip: [6, 70],
  rightTip: [234, 58],
  /** Pixels per world unit of flex. */
  px: 30,
} as const;

export const FACE = {
  eyeL: [103, 88],
  eyeR: [137, 88],
  eyeRx: 8,
  eyeRy: 10,
  smileY: 104,
} as const;

/** Pixels per world unit for body bob and tail sway. */
export const BOB_PX = 24;
export const TAIL_PX = 36;

/** Ripples sit under the body: centre and how far the largest grows. */
export const RIPPLES = { cx: 120, cy: 152, count: 3, rx: 112, ry: 14 } as const;

/** How wide the manta draws: about 60% of the screen on the hero screens, never clipping at 320. */
export function mantaWidth(size: number, windowWidth: number): number {
  const fraction = size >= 120 ? 0.64 : size >= 80 ? 0.58 : 0.45;
  return Math.round(Math.max(120, Math.min(windowWidth - 48, 380, windowWidth * fraction)));
}
