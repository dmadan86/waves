import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const UI_DIR = join(__dirname, '../../../packages/ui/src');
const MOBILE_DIR = join(__dirname, '../src');
const ANIMATES = /\bAnimated\b|withTiming|withSpring|withRepeat|LayoutAnimation|useAnimatedStyle/;
const READS_MOTION = /useReducedMotion|isReduceMotionEnabled/;

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : [],
  );
}

describe('packages/ui honours Reduce Motion', () => {
  it('every animated component reads the reduced-motion source', () => {
    const offenders = files(UI_DIR)
      .filter((f) => !f.endsWith('reducedMotion.tsx'))
      .map((f) => ({ f, src: readFileSync(f, 'utf8') }))
      .filter(({ src }) => ANIMATES.test(src) && !READS_MOTION.test(src))
      .map(({ f }) => f.slice(UI_DIR.length + 1));
    expect(offenders).toEqual([]);
  });

  it('keeps the shared hook and OS preference listener as the only sources', () => {
    const all = [...files(MOBILE_DIR), ...files(UI_DIR)].map((f) => ({
      f,
      src: readFileSync(f, 'utf8'),
    }));
    const hookImports = all
      .filter(({ src }) =>
        /\buseReducedMotion\b[\s\S]{0,180}?from\s*['"]react-native-reanimated['"]/.test(src),
      )
      .map(({ f }) => f);
    const osReads = all
      // The shared module below is the sole permitted OS preference source.
      .filter(
        ({ f, src }) =>
          f !== join(UI_DIR, 'reducedMotion.tsx') &&
          (/\bisReduceMotionEnabled\s*\(/.test(src) ||
            /addEventListener\s*\(\s*['"]reduceMotionChanged['"]/.test(src)),
      )
      .map(({ f }) => f);
    expect(hookImports).toEqual([]);
    expect(osReads).toEqual([]);
  }, 15000);
});
