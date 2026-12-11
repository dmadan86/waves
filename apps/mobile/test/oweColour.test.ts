/**
 * Owing is normal, not an error: the owe tokens are a calm amber, red stays for
 * errors/overdue/delete. Contrast is checked numerically (WCAG 2.x).
 */
import { describe, expect, it } from 'vitest';

import { darkTheme, lightTheme } from '../../../packages/ui/src/themes';

const lum = (hex: string) => {
  const c = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
};
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

describe.each([
  ['light', lightTheme],
  ['dark', darkTheme],
])('owe colour (%s)', (_name, theme) => {
  const c = theme.color;
  it('text passes 4.5:1 on the page, a card and its own soft wash', () => {
    for (const bg of [c.bg, c.surface, c.oweSoft])
      expect(ratio(c.oweText, bg)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(c.owe, c.surface)).toBeGreaterThanOrEqual(4.5);
  });
  it('is not the error red', () => {
    expect(c.owe).not.toBe(c.negative);
    expect(c.oweText).not.toBe(c.negativeText);
  });
  it('differs from owed-to-you in lightness, not just hue', () => {
    expect(ratio(c.oweText, c.positive)).toBeGreaterThanOrEqual(1.25);
  });
});

it('owe wash holds white text on every stop', () => {
  for (const stop of lightTheme.gradient.owe)
    expect(ratio('#FFFFFF', stop)).toBeGreaterThanOrEqual(4.5);
  for (const stop of darkTheme.gradient.owe)
    expect(ratio('#FFFFFF', stop)).toBeGreaterThanOrEqual(4.5);
});
