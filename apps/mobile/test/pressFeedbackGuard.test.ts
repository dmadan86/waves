/**
 * Press feedback comes from the shared hooks (`packages/ui/src/pressFeedback.tsx`), never from a
 * per-component opacity dim: rows highlight, buttons and chips scale. This guards the primitives so
 * a new one cannot slip back to `opacity: pressed ? ...`.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const UI = join(__dirname, '../../../packages/ui/src');
const SRC = join(__dirname, '../src');

const PRIMITIVES: readonly [string, RegExp][] = [
  [join(UI, 'components/Button.tsx'), /usePressScale/],
  [join(UI, 'components/Chip.tsx'), /usePressScale/],
  [join(UI, 'components/ListRow.tsx'), /usePressWash/],
  [join(SRC, 'components/standard/ListItem.tsx'), /usePressWash/],
  [join(SRC, 'components/standard/parts.tsx'), /usePressWash/],
];

describe('press feedback in the shared primitives', () => {
  for (const [path, hook] of PRIMITIVES) {
    const text = readFileSync(path, 'utf8');
    const name = path.slice(path.lastIndexOf('/') + 1);
    it(`${name} uses the shared press hook`, () => {
      expect(text).toMatch(hook);
    });
    it(`${name} has no opacity dim on press`, () => {
      expect(text).not.toMatch(/opacity:\s*pressed\s*\?/);
    });
  }

  it('uses the spring and scales the design asks for', () => {
    const text = readFileSync(join(UI, 'pressFeedback.tsx'), 'utf8');
    expect(text).toMatch(/PRESS_SPRING = \{ damping: 18, stiffness: 280, mass: 0.5 \}/);
    expect(text).toMatch(/PRESS_SCALE = 0\.97/);
    expect(text).toMatch(/CARD_PRESS_SCALE = 0\.98/);
    expect(text).toMatch(/WASH_OUT_MS = 150/);
    expect(text).toMatch(/useNativeDriver: true/);
  });
});
