/** How a row of equal-width segments fits its track: icons go first, then the text shrinks, then it wraps. */
export interface SegmentFit {
  showIcons: boolean;
  /** Text scale, 1 down to 0.85. */
  textScale: number;
  lines: 1 | 2;
}

const FONT = 13;
/** Average glyph width as a share of the font size; generous enough for Tamil and Hindi. */
const GLYPH = 0.5;
const ICON = 16;
const PAD = 8;
export const MIN_TEXT_SCALE = 0.85;

export function segmentFit(opts: {
  trackWidth: number;
  labels: readonly string[];
  hasIcons: boolean;
  fontScale?: number;
}): SegmentFit {
  const { trackWidth, labels, hasIcons, fontScale = 1 } = opts;
  if (trackWidth <= 0 || labels.length === 0)
    return { showIcons: hasIcons, textScale: 1, lines: 1 };
  const room = (trackWidth - 4) / labels.length - PAD;
  const widest = Math.max(...labels.map((l) => l.length)) * FONT * GLYPH * fontScale;
  if (hasIcons && widest + ICON <= room) return { showIcons: true, textScale: 1, lines: 1 };
  if (widest <= room) return { showIcons: false, textScale: 1, lines: 1 };
  if (widest * MIN_TEXT_SCALE <= room)
    return { showIcons: false, textScale: MIN_TEXT_SCALE, lines: 1 };
  return { showIcons: false, textScale: MIN_TEXT_SCALE, lines: 2 };
}
