/** The manta's outlines as SVG path strings, built from per-station flex so every part of a fin can bend. */

function n(v: number): string {
  'worklet';
  return v.toFixed(1);
}

/** A smooth curve through the points [x0, y0, x1, y1, ...] (Catmull-Rom as cubic segments). */
function curve(pts: number[], first: 'M' | 'L'): string {
  'worklet';
  const count = pts.length / 2;
  let d = `${first} ${n(pts[0] as number)} ${n(pts[1] as number)} `;
  for (let i = 1; i < count; i++) {
    const x0 = pts[2 * Math.max(0, i - 2)] as number;
    const y0 = pts[2 * Math.max(0, i - 2) + 1] as number;
    const x1 = pts[2 * (i - 1)] as number;
    const y1 = pts[2 * (i - 1) + 1] as number;
    const x2 = pts[2 * i] as number;
    const y2 = pts[2 * i + 1] as number;
    const x3 = pts[2 * Math.min(count - 1, i + 1)] as number;
    const y3 = pts[2 * Math.min(count - 1, i + 1) + 1] as number;
    d +=
      `C ${n(x1 + (x2 - x0) / 6)} ${n(y1 + (y2 - y0) / 6)} ` +
      `${n(x2 - (x3 - x1) / 6)} ${n(y2 - (y3 - y1) / 6)} ${n(x2)} ${n(y2)} `;
  }
  return d;
}

export interface WingSpec {
  rootX: number;
  tipX: number;
  top: readonly number[];
  bottom: readonly number[];
}

/**
 * One wing: the top edge out to the tip and the bottom edge back, each lifted station by
 * station by `flex` (pixels up, five values from the root to the tip), so the fin bends as
 * a curve rather than hinging as a plank.
 */
export function wingPath(spec: WingSpec, flex: readonly number[]): string {
  'worklet';
  const last = spec.top.length - 1;
  const top: number[] = [];
  const bottom: number[] = [];
  for (let k = 0; k <= last; k++) {
    const x = spec.rootX + (spec.tipX - spec.rootX) * (k / last);
    top.push(x, (spec.top[k] as number) - (flex[k] as number));
  }
  for (let k = last; k >= 0; k--) {
    const x = spec.rootX + (spec.tipX - spec.rootX) * (k / last);
    bottom.push(x, (spec.bottom[k] as number) - (flex[k] as number));
  }
  return `${curve(top, 'M')}${curve(bottom, 'L')}Z`;
}

/**
 * The thin tapered tail, rooted under the back-centre of the body and trailing out below the far wing, an S that travels to the tip: the middle sways by `mid` pixels and
 * the tip by `tip` (a beat later), opposite ways, so it curves rather than swings.
 */
export function tailPath(mid: number, tip: number): string {
  'worklet';
  return (
    `M 134 102 C 160 ${n(96 - mid)} 186 ${n(122 + mid)} 214 ${n(128 - tip)} ` +
    `C 188 ${n(130 + mid)} 160 ${n(114 - mid)} 134 114 Z`
  );
}

/** The wide, round head and body dome, a little left of the wing roots (the near side). */
export const DOME_PATH =
  'M 50 100 C 50 74 78 54 108 54 C 138 54 166 74 166 100 C 166 114 140 123 108 123 C 76 123 50 114 50 100 Z';
