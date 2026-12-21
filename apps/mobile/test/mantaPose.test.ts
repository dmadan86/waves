import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { aboutMatrix } from '../src/components/companion/mantaTransform';
import { FIN, PIVOT, VIEW } from '../src/components/companion/mantaTheme';
import { wingFlex } from '../src/lib/voice/mantaMotion';

const art = readFileSync(`${__dirname}/../src/components/companion/mantaArtwork.tsx`, 'utf8');
const svg = readFileSync(`${__dirname}/../../../docs/design/manta/waves-blue-manta.svg`, 'utf8');

/** Applies a `matrix(a b c d e f)` string to a point. */
function apply(m: string, x: number, y: number): [number, number] {
  const [a, b, c, d, e, f] = (m.match(/-?\d+\.?\d*/g) ?? []).map(Number) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  return [a * x + c * y + e, b * x + d * y + f];
}

describe('owner artwork', () => {
  it('ports every path, gradient stop and ellipse of the SVG', () => {
    const count = (s: string, re: RegExp) => (s.match(re) ?? []).length;
    expect(count(art, /<Path\b/g)).toBe(count(svg, /<path\b/g));
    expect(count(art, /<Stop\b/g)).toBe(count(svg, /<stop\b/g));
    expect(count(art, /<Circle\b/g)).toBe(count(svg, /<circle\b/g));
    expect(count(art, /<(Animated)?Ellipse\b/g)).toBe(count(svg, /<ellipse\b/g));
    // Every path's data is copied verbatim.
    for (const d of svg.match(/ d="[^"]+"/g) ?? []) expect(art).toContain(d.trim());
  });
  it('gradient ids are unique per instance', () => {
    expect(art).not.toMatch(/id="[a-zA-Z]+"/);
    expect(art).toContain('id={`${u}-bluePorcelain`}');
    expect(art).not.toMatch(/url\(#[a-zA-Z]/);
  });
  it('names every moving part', () => {
    for (const k of ['manta', 'tail', 'finL', 'finR', 'eyeL', 'eyeR', 'shadow']) {
      expect(art).toContain(`animatedProps={a.${k}}`);
    }
    expect(art).toContain('animatedProps={a.ripple[2]}');
  });
  it('crops the empty top and bottom but keeps the whole drawing', () => {
    expect(VIEW.y).toBeLessThanOrEqual(80 - 20);
    expect(VIEW.y + VIEW.h).toBeGreaterThanOrEqual(410);
    expect(VIEW.x).toBeLessThanOrEqual(50);
    expect(VIEW.x + VIEW.w).toBeGreaterThanOrEqual(709);
  });
});

describe('fin and part transforms', () => {
  it('leave the pivot where it is and rotate the tip about it', () => {
    const [px, py] = PIVOT.finL;
    const m = aboutMatrix(px, py, 10, 0.1, 1, 0, 0);
    const [x, y] = apply(m, px, py);
    expect(x).toBeCloseTo(px, 2);
    expect(y).toBeCloseTo(py, 2);
  });
  it('a positive flex lifts the left tip and, mirrored, the right tip', () => {
    const left = apply(aboutMatrix(PIVOT.finL[0], PIVOT.finL[1], 8, 0.15, 1, 0, 0), 50, 183);
    expect(left[1]).toBeLessThan(183);
    const right = apply(aboutMatrix(PIVOT.finR[0], PIVOT.finR[1], -8, -0.15, 1, 0, 0), 709, 125);
    expect(right[1]).toBeLessThan(125);
  });
  it('shear moves the tip more than the root', () => {
    const move = (x: number) =>
      Math.abs(apply(aboutMatrix(351, 222, 0, 0.2, 1, 0, 0), x, 200)[1] - 200);
    expect(move(50)).toBeGreaterThan(move(300));
  });
  it('a blink squashes an eye about its centre and a flat smile stays put', () => {
    const [ex, ey] = PIVOT.eyeL;
    const shut = aboutMatrix(ex, ey, 0, 0, 0.12, 0, 0);
    expect(apply(shut, ex, ey)[1]).toBeCloseTo(ey, 2);
    expect(Math.abs(apply(shut, ex, ey - 20)[1] - ey)).toBeCloseTo(20 * 0.12, 2);
  });
  it('keeps both fin tips and the tail inside the box at silence and at a loud peak', () => {
    const lift = 0.125 * 70 + 16;
    for (const level of [0, 1]) {
      for (let p = 0; p < 7; p += 0.1) {
        const lm = wingFlex(0.5, p, level, 1, 0);
        const lt = wingFlex(1, p, level, 1, 0);
        const rm = wingFlex(0.5, p, level, 1, 0.45);
        const rt = wingFlex(1, p, level, 1, 0.45);
        const l = apply(
          aboutMatrix(PIVOT.finL[0], PIVOT.finL[1], lm * FIN.deg, lt * FIN.shear, 1, 0, -lift),
          50,
          183,
        );
        const r = apply(
          aboutMatrix(PIVOT.finR[0], PIVOT.finR[1], -rm * FIN.deg, -rt * FIN.shear, 1, 0, -lift),
          709,
          125,
        );
        for (const [x, y] of [l, r] as const) {
          expect(y).toBeGreaterThan(VIEW.y);
          expect(y).toBeLessThan(VIEW.y + VIEW.h);
          expect(x).toBeGreaterThan(VIEW.x - 1);
          expect(x).toBeLessThan(VIEW.x + VIEW.w + 1);
        }
      }
    }
  });
});
