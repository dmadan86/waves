/** The splash: one sweep, no hold, a quick fade; it leaves as soon as the app is ready. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = readFileSync(
  join(__dirname, '..', 'src', 'components', 'AnimatedSplash.tsx'),
  'utf8',
);

describe('AnimatedSplash exit', () => {
  it('leaves as soon as the app is ready (the sweep never holds it), or at the cap', () => {
    expect(source).toContain('const leaving = appReady || waitedEnough;');
    expect(source).toContain('const MAX_WAIT_MS = 2000;');
  });

  it('has no hold, then fades 160ms with a slight scale-up on the mark', () => {
    expect(source).not.toContain('HOLD_MS');
    expect(source).toContain('const FADE_MS = 160;');
    expect(source).toContain('const FADE_SCALE = 1.04;');
  });

  it('starts the fade only after the app is ready and two frames have painted', () => {
    const hold = source.indexOf('raf = requestAnimationFrame');
    const fade = source.indexOf('fieldOpacity.value = withTiming(0');
    expect(hold).toBeGreaterThan(-1);
    expect(source.indexOf('if (!leaving')).toBeLessThan(hold);
    expect(source.match(/requestAnimationFrame/g)?.length).toBeGreaterThanOrEqual(2);
    expect(fade).toBeGreaterThan(hold);
  });

  it('is one flat colour: no gradient wash', () => {
    expect(source).not.toContain('LinearGradient');
    expect(source).not.toContain('WASH');
  });

  it('with reduce motion plays no sweep and no scale', () => {
    expect(source).toMatch(/if \(reduceMotion\) \{\s+sweep\.value = 1;/);
    expect(source).toMatch(/if \(!reduceMotion\)\s+markScale\.value/);
  });
});
