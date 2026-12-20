/**
 * The Blue Manta's colours and geometry, in one place. Change a colour or a
 * shape here and nothing in the voice logic moves. The drawing is in a
 * 240 x 170 box, the manta seen three-quarters from the front.
 */

export const MANTA = {
  // The reference blue (#0A66C2) with its light and shade.
  blue: '#0A66C2',
  blueLight: '#3F9BEA',
  blueDark: '#054A93',
  blueDeep: '#053E7C',
  tail: '#0A5BA8',
  finBlue: '#2F86DC',
  /** The ice-blue / ivory underside. */
  ice: '#CFE6FB',
  eye: '#0A1D3A',
  eyeShine: '#FFFFFF',
  eyeGlint: '#8EC2F2',
  ripple: '#48A0FF',
} as const;

export const BOX = { w: 240, h: 170 } as const;

/** Wing tips at rest and how many pixels one world unit of flex moves them. */
export const WING = {
  leftTip: [14, 104],
  rightTip: [226, 84],
  /** Pixels per world unit of flex. */
  px: 30,
} as const;

export const FACE = {
  eyeL: [102, 88],
  eyeR: [138, 88],
  eyeRx: 6.5,
  eyeRy: 8.3,
  smileY: 103,
} as const;

/** Pixels per world unit for body bob and tail sway. */
export const BOB_PX = 24;
export const TAIL_PX = 60;

/** Ripples sit under the body: centre and how far the largest grows. */
export const RIPPLES = { cx: 120, cy: 150, count: 3, rx: 104, ry: 14 } as const;
