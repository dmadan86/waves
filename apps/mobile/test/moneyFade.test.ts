import { darkTheme, lightTheme } from '../../../packages/ui/src/themes';
import { fadedFractionColor } from '../../../packages/ui/src/fadedFraction';
import { describe, expect, it } from 'vitest';

describe('faded cents', () => {
  it('stay readable: ink fades, a colour already near 4.5 does not', () => {
    for (const th of [lightTheme, darkTheme]) {
      const c = th.color;
      expect(fadedFractionColor(c.text, [c.bg, c.surface])).toMatch(/^#[0-9a-f]{8}$/i);
    }
    expect(fadedFractionColor(lightTheme.color.positive, [lightTheme.color.bg])).toBe(
      lightTheme.color.positive,
    );
  });
});
