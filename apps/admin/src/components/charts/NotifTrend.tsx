'use client';

import type { NotifTrendPoint } from '@/lib/notifUsage';

import { LineTrend, type LineSeries } from './LineTrend';
import { PALETTE } from './palette';

const SERIES: readonly LineSeries<'delivered' | 'failed' | 'noToken'>[] = [
  { key: 'delivered', label: 'Delivered', color: PALETTE.green, area: true },
  { key: 'failed', label: 'Failed with a token', color: PALETTE.red },
  { key: 'noToken', label: 'No token', color: PALETTE.amber },
];

/** Pushes per day: delivered (area), with real failures and no-token rows as lines. */
export function NotifTrend({ points }: { points: NotifTrendPoint[] }) {
  return <LineTrend points={points} series={SERIES} summary={describe(points)} />;
}

function describe(points: readonly NotifTrendPoint[]): string {
  if (points.length === 0) return 'Pushes: no data';
  const total = (pick: (p: NotifTrendPoint) => number) =>
    points.reduce((sum, p) => sum + pick(p), 0).toLocaleString('en-IN');
  return `Pushes over ${points.length} days: ${total((p) => p.delivered)} delivered, ${total((p) => p.failed)} failed with a token, ${total((p) => p.noToken)} not sent for lack of a token`;
}
