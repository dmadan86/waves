/** A colour that is not a plain #rrggbb (a named or rgba override) is left unfaded. */
export const rgb = (hex: string): number[] | null =>
  /^#[0-9a-fA-F]{6}$/.test(hex) ? [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) : null;

const luminance = (c: number[]): number => {
  const [r = 0, g = 0, b = 0] = c.map((v) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (a: number[], b: number[]): number => {
  const [hi = 0, lo = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/**
 * The paise read as secondary, but never under 4.5:1: the fade is the faintest
 * mix of the tone's own colour into the page (45% at most) that still passes on
 * both the page and the card surface. A tone already near 4.5 (light-mode
 * green) gets no fade. Written as a colour, same hue as the amount.
 */
export function fadedFractionColor(base: string, backdrops: readonly string[]): string {
  const fg = rgb(base);
  const bgs = backdrops.map(rgb);
  if (!fg || bgs.some((c) => !c)) return base;
  for (let step = 0.55; step < 1; step += 0.05) {
    // Check the alpha that is actually written: 8-bit, not the ideal fraction.
    const encoded = Math.round(step * 255);
    const alpha = encoded / 255;
    const ok = bgs.every((bg) => {
      const back = bg as number[];
      return (
        contrast(
          fg.map((v, i) => v * alpha + (back[i] ?? 0) * (1 - alpha)),
          back,
        ) >= 4.5
      );
    });
    if (ok) return `${base}${encoded.toString(16).padStart(2, '0')}`;
  }
  return base;
}
