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

/**
 * Both wings as one shape: swept out and slightly back, the trailing edge
 * concave, the tips lifting and tapering, the leading edge a soft curve.
 */
export function bodyPath(l: WingFlexPx, r: WingFlexPx): string {
  'worklet';
  const [lx, ly] = WING.leftTip;
  const [rx, ry] = WING.rightTip;
  return (
    `M ${n(lx)} ${n(ly - l.tip)} ` +
    `C 32 ${n(84 - l.b)} 74 ${n(76 - l.a * 0.5)} 112 68 ` +
    `C 116 66 124 66 128 68 ` +
    `C 166 ${n(74 - r.a * 0.5)} 208 ${n(72 - r.b)} ${n(rx)} ${n(ry - r.tip)} ` +
    `C 208 ${n(92 - r.b * 0.8)} 170 ${n(110 - r.a * 0.4)} 132 114 ` +
    `C 126 116 114 116 108 114 ` +
    `C 70 ${n(110 - l.a * 0.4)} 34 ${n(98 - l.b * 0.8)} ${n(lx)} ${n(ly - l.tip)} Z`
  );
}

/** The leading edge alone: a thin lighter rim drawn along it. */
export function rimPath(l: WingFlexPx, r: WingFlexPx): string {
  'worklet';
  const [lx, ly] = WING.leftTip;
  const [rx, ry] = WING.rightTip;
  return (
    `M ${n(rx)} ${n(ry - r.tip)} ` +
    `C 208 ${n(92 - r.b * 0.8)} 170 ${n(110 - r.a * 0.4)} 132 114 ` +
    `C 126 116 114 116 108 114 ` +
    `C 70 ${n(110 - l.a * 0.4)} 34 ${n(98 - l.b * 0.8)} ${n(lx)} ${n(ly - l.tip)}`
  );
}

/** The thin tapered tail, long, curving up behind the right side; its tip sways by `sway` pixels. */
export function tailPath(sway: number): string {
  'worklet';
  return (
    `M 132 72 C 150 44 ${n(176 + sway * 0.5)} 24 ${n(216 + sway)} 6 ` +
    `C ${n(180 + sway * 0.5)} 28 154 50 142 70 Z`
  );
}

/** The raised, rounded head and body dome, clearly above the wing line. */
export const DOME_PATH =
  'M 76 100 C 76 70 98 54 120 54 C 142 54 164 70 164 100 C 164 113 146 119 120 119 C 94 119 76 113 76 100 Z';
