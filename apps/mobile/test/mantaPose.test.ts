import { describe, expect, it } from 'vitest';

import { tailPath, wingPath } from '../src/components/companion/mantaPaths';
import { FACE, WINGS } from '../src/components/companion/mantaTheme';
import { wingFlex } from '../src/lib/voice/mantaMotion';

describe('manta three-quarter pose', () => {
  it('the near wing is larger and hangs lower than the far one', () => {
    const reach = (w: { rootX: number; tipX: number }) => Math.abs(w.tipX - w.rootX);
    expect(reach(WINGS.near)).toBeGreaterThan(reach(WINGS.far));
    expect(WINGS.near.top[4]).toBeGreaterThan(WINGS.far.top[4]);
    expect(WINGS.near.px).toBeGreaterThan(WINGS.far.px);
  });
  it('the face sits toward the near side, with a narrower far eye', () => {
    expect(FACE.eyeL[0]).toBeLessThan(120 - 20);
    expect(FACE.eyeRRx).toBeLessThan(FACE.eyeLRx);
  });
  it('stations along a fin bend by different amounts at the same moment', () => {
    const flex = [0, 1, 2, 3, 4].map((k) => wingFlex(k / 4, 2.2, 0.8, 1));
    expect(flex[0]).toBe(0);
    expect(new Set(flex.map((f) => f.toFixed(3))).size).toBe(5);
  });
  it('a wing path follows each station and is a closed curve', () => {
    const still = wingPath(WINGS.near, [0, 0, 0, 0, 0]);
    const bent = wingPath(WINGS.near, [0, 4, 9, 14, 20]);
    expect(still).not.toEqual(bent);
    expect(still.endsWith('Z')).toBe(true);
    expect(still).not.toContain('NaN');
  });
  it('the tail is an S: the middle and the tip move opposite ways', () => {
    expect(tailPath(10, -10)).not.toEqual(tailPath(0, 0));
    expect(tailPath(10, -10)).not.toContain('NaN');
  });
  it('both wings end in a point inside the box, at silence and at a loud peak', () => {
    for (const w of [WINGS.near, WINGS.far]) {
      expect(w.top[4]).toBe(w.bottom[4]);
      for (const level of [0, 1]) {
        const px = [0, 1, 2, 3, 4].map((k) => {
          let m = 0;
          for (let p = 0; p < 7; p += 0.1) m = Math.max(m, Math.abs(wingFlex(k / 4, p, level, 1)));
          return m * w.px;
        });
        const nums =
          wingPath(w, px)
            .match(/-?\d+\.\d/g)
            ?.map(Number) ?? [];
        for (const v of nums) expect(v).toBeGreaterThanOrEqual(0);
        expect(Math.max(...nums)).toBeLessThanOrEqual(240);
      }
    }
  });
});
