import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The Android build ships only the icon glyphs the code names. This fails when
// code names a glyph the subset lacks (it would draw as a blank box); fix by
// running `node scripts/subset-icon-fonts.mjs` (see the script's header).
import { FONTS, glyphMap, usedNames } from '../scripts/subset-icon-fonts.mjs';

describe('icon font subsets', () => {
  for (const font of Object.keys(FONTS)) {
    it(`${font} subset has every glyph the code uses`, () => {
      const shipped = new Set<string>(
        JSON.parse(readFileSync(join(__dirname, `../assets/icon-fonts/${font}.json`), 'utf8')),
      );
      const missing = (usedNames(glyphMap(font)) as string[]).filter((n) => !shipped.has(n));
      expect(missing).toEqual([]);
    }, 60000);
  }
});
