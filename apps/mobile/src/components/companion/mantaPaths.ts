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
 * Wings and body as ONE flattened diamond: thick at the root (the top edge rises from
 * the body's shoulders, the bottom edge drops to its lower sides), tapering only toward
 * the lifted tips.
 */
export function bodyPath(l: WingFlexPx, r: WingFlexPx): string {
  'worklet';
  const [lx, ly] = WING.leftTip;
  const [rx, ry] = WING.rightTip;
  return (
    `M ${n(lx)} ${n(ly - l.tip)} ` +
    `C 30 ${n(74 - l.b)} 62 ${n(62 - l.a * 0.5)} 94 58 ` +
    `C 108 55 132 55 146 58 ` +
    `C 178 ${n(62 - r.a * 0.5)} 210 ${n(70 - r.b)} ${n(rx)} ${n(ry - r.tip)} ` +
    `C 212 ${n(96 - r.b * 0.8)} 182 ${n(118 - r.a * 0.4)} 148 124 ` +
    `C 134 128 106 128 92 124 ` +
    `C 58 ${n(118 - l.a * 0.4)} 28 ${n(98 - l.b * 0.8)} ${n(lx)} ${n(ly - l.tip)} Z`
  );
}

/** The lower edge alone: a thin lighter rim drawn along it. */
export function rimPath(l: WingFlexPx, r: WingFlexPx): string {
  'worklet';
  const [lx, ly] = WING.leftTip;
  const [rx, ry] = WING.rightTip;
  return (
    `M ${n(rx)} ${n(ry - r.tip)} ` +
    `C 212 ${n(96 - r.b * 0.8)} 182 ${n(118 - r.a * 0.4)} 148 124 ` +
    `C 134 128 106 128 92 124 ` +
    `C 58 ${n(118 - l.a * 0.4)} 28 ${n(98 - l.b * 0.8)} ${n(lx)} ${n(ly - l.tip)}`
  );
}

/** The thin tapered tail, short, trailing out behind the right side; its tip sways by `sway` pixels. */
export function tailPath(sway: number): string {
  'worklet';
  return (
    `M 138 66 C 154 50 ${n(174 + sway * 0.5)} 40 ${n(196 + sway)} 32 ` +
    `C ${n(176 + sway * 0.5)} 44 156 55 146 67 Z`
  );
}

/** The wide, flat head and body dome (about 1.7:1) that blends into the wing roots. */
export const DOME_PATH =
  'M 62 100 C 62 74 90 56 120 56 C 150 56 178 74 178 100 C 178 114 152 123 120 123 C 88 123 62 114 62 100 Z';
