import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const DIR = join(__dirname, '../../../packages/ui/src');
const ANIMATES = /\bAnimated\b|withTiming|withSpring|withRepeat|LayoutAnimation|useAnimatedStyle/;
const READS_MOTION = /useReducedMotion|isReduceMotionEnabled/;

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : [],
  );
}

describe('packages/ui honours Reduce Motion', () => {
  it('every animated component reads the reduced-motion source', () => {
    const offenders = files(DIR)
      .filter((f) => !f.endsWith('reducedMotion.tsx'))
      .map((f) => ({ f, src: readFileSync(f, 'utf8') }))
      .filter(({ src }) => ANIMATES.test(src) && !READS_MOTION.test(src))
      .map(({ f }) => f.slice(DIR.length + 1));
    expect(offenders).toEqual([]);
  });
});
