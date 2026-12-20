import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { mantaWidth } from '../src/components/companion/mantaTheme';

/**
 * Anything an animated prop, style or frame callback calls runs on the UI thread,
 * where a plain function is a "Remote Function" and crashes. So every lowercase
 * helper in the manta's files must carry the 'worklet' directive.
 */
const FILES = [
  'components/companion/mantaPaths.ts',
  'components/companion/MantaArt.tsx',
  'lib/voice/mantaMotion.ts',
];
/** Runs from effects on the JS thread, never from a worklet. */
const JS_THREAD = new Set(['assign']);

const read = (p: string): string => readFileSync(`${__dirname}/../src/${p}`, 'utf8');

/** The text of each top-level lowercase function, from its name to the next top-level item. */
function helpers(source: string): { name: string; body: string }[] {
  const out: { name: string; body: string }[] = [];
  const start =
    /^(?:export )?function ([a-z]\w*)\b|^(?:export )?const ([a-z]\w*)\s*(?::[^=]+)?=\s*(?:\([^)]*\)|\w+)\s*(?::[^=]+)?=>/gm;
  const marks = [...source.matchAll(start)];
  marks.forEach((m, i) => {
    const end = marks[i + 1]?.index ?? source.length;
    out.push({ name: (m[1] ?? m[2]) as string, body: source.slice(m.index ?? 0, end) });
  });
  return out;
}

describe('manta worklets', () => {
  for (const file of FILES) {
    it(`${file}: every helper is a worklet`, () => {
      const found = helpers(read(file)).filter((h) => !JS_THREAD.has(h.name));
      expect(found.length).toBeGreaterThan(0);
      for (const h of found) {
        // The directive must open the body (after the signature), not just appear somewhere.
        expect(h.body, `${h.name} in ${file}`).toMatch(/\{\s*'worklet';/);
      }
    });
  }

  it('the scan sees a helper that lacks the directive', () => {
    const bad = helpers("const n = (v: number) => v.toFixed(1);\nfunction ok() {\n  'worklet';\n}");
    expect(bad.map((h) => h.name)).toEqual(['n', 'ok']);
    expect(bad[0]?.body).not.toMatch(/\{\s*'worklet';/);
  });
});

describe('manta size', () => {
  it('is about 60% of a 405 wide screen on the hero screens and never clips at 320', () => {
    expect(mantaWidth(132, 405)).toBeGreaterThanOrEqual(240);
    expect(mantaWidth(84, 405)).toBeGreaterThanOrEqual(230);
    for (const size of [72, 84, 96, 132])
      expect(mantaWidth(size, 320)).toBeLessThanOrEqual(320 - 48);
    expect(mantaWidth(132, 1000)).toBeLessThanOrEqual(380);
  });
});
