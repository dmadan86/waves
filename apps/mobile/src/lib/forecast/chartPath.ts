/** Geometry for the balance band: pure, so it is tested without a screen. */

import type { ChartPoint } from './viewModel';

export interface BandGeometry {
  /** Closed polygon between the expected line (top) and the conservative line (bottom). */
  readonly band: string;
  readonly expectedLine: string;
  readonly lowLine: string;
  /** y of the zero line, or null when the range stays on one side of it. */
  readonly zeroY: number | null;
  /** Dot on the tightest day. */
  readonly lowest: { readonly x: number; readonly y: number } | null;
}

const MAX_POINTS = 120;

/** Evenly thins a long series, always keeping the first and last day. */
export function thin<T>(items: readonly T[], max = MAX_POINTS): T[] {
  if (items.length <= max) return [...items];
  const out: T[] = [];
  for (let i = 0; i < max; i++) out.push(items[Math.round((i * (items.length - 1)) / (max - 1))]!);
  return out;
}

export function bandGeometry(
  points: readonly ChartPoint[],
  width: number,
  height: number,
  lowestDate: string | null,
  pad = 6,
): BandGeometry | null {
  if (points.length < 2 || width <= 0 || height <= 0) return null;
  const shown = thin(points);
  let min = Infinity;
  let max = -Infinity;
  for (const p of shown) {
    min = Math.min(min, p.low, p.expected);
    max = Math.max(max, p.low, p.expected);
  }
  const span = max - min || 1;
  const x = (i: number) => pad + (i / (shown.length - 1)) * (width - pad * 2);
  const y = (v: number) => pad + (1 - (v - min) / span) * (height - pad * 2);
  const top = shown.map(
    (p, i) => `${i === 0 ? 'M' : 'L'} ${x(i).toFixed(1)} ${y(p.expected).toFixed(1)}`,
  );
  const bottom = shown.map(
    (p, i) => `${i === 0 ? 'M' : 'L'} ${x(i).toFixed(1)} ${y(p.low).toFixed(1)}`,
  );
  const back = [...shown].map((p, i) => `L ${x(i).toFixed(1)} ${y(p.low).toFixed(1)}`).reverse();
  const at = lowestDate ? shown.findIndex((p) => p.date >= lowestDate) : -1;
  return {
    band: `${top.join(' ')} ${back.join(' ')} Z`,
    expectedLine: top.join(' '),
    lowLine: bottom.join(' '),
    zeroY: min < 0 && max > 0 ? y(0) : null,
    lowest: at >= 0 ? { x: x(at), y: y(shown[at]!.low) } : null,
  };
}
