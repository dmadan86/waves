/** The manta's outlines as SVG path strings, built from the wing flex so they can animate. */

import { WING } from './mantaTheme';

export interface WingFlexPx {
  /** Pixels up at 0.5, 0.8 and 1 of the way to the tip. */
  a: number;
  b: number;
  tip: number;
}

function n(v: number): string {
  'worklet';
  return v.toFixed(1);
}

/** The whole body and both wings. */
export function bodyPath(l: WingFlexPx, r: WingFlexPx): string {
  'worklet';
  const [lx, ly] = WING.leftTip;
  const [rx, ry] = WING.rightTip;
  return (
    `M ${n(lx)} ${n(ly - l.tip)} ` +
    `C 44 ${n(84 - l.b)} 88 ${n(56 - l.a * 0.4)} 120 56 ` +
    `C 152 ${n(56 - r.a * 0.4)} 196 ${n(68 - r.b)} ${n(rx)} ${n(ry - r.tip)} ` +
    `C 196 ${n(98 - r.b * 0.8)} 158 122 122 126 ` +
    `C 86 126 46 ${n(118 - l.b * 0.8)} ${n(lx)} ${n(ly - l.tip)} Z`
  );
}

/** The leading edge alone, for the ice-blue underside lip drawn just below the body. */
export function lipPath(l: WingFlexPx, r: WingFlexPx): string {
  'worklet';
  const [lx, ly] = WING.leftTip;
  const [rx, ry] = WING.rightTip;
  return (
    `M ${n(rx)} ${n(ry - r.tip + 3)} ` +
    `C 196 ${n(101 - r.b * 0.8)} 158 125 122 129 ` +
    `C 86 129 46 ${n(121 - l.b * 0.8)} ${n(lx)} ${n(ly - l.tip + 3)}`
  );
}

/** The thin tapered tail, its tip swaying by `sway` pixels. */
export function tailPath(sway: number): string {
  'worklet';
  const s = sway;
  return (
    `M 115 62 C 122 46 ${n(134 + s * 0.5)} 30 ${n(147 + s)} 12 ` +
    `C ${n(141 + s * 0.5)} 32 130 48 125 62 Z`
  );
}
