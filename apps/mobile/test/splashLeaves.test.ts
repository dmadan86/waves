/** The splash has no forced minimum: it leaves when the app is ready, with a short fade. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = readFileSync(
  join(__dirname, '..', 'src', 'components', 'AnimatedSplash.tsx'),
  'utf8',
);

describe('AnimatedSplash exit', () => {
  it('leaves on ready or the cap, never waiting for the mark to finish drawing', () => {
    expect(source).toContain('const leaving = appReady || waitedEnough;');
    expect(source).not.toMatch(/drawn\s*&&/);
    expect(source).toContain('const MAX_WAIT_MS = 2000;');
  });

  it('fades for 150ms with no scale-up, and skips the draw when already ready', () => {
    expect(source).toContain('const LIFT_MS = 150;');
    expect(source).not.toContain('1.12');
    expect(source).toContain('isLaunchReady()');
  });
});
