'use client';

import type { VoiceTrendPoint } from '@/lib/voiceUsage';

import { LineTrend, type LineSeries } from './LineTrend';
import { PALETTE } from './palette';

const SERIES: readonly LineSeries<'clips' | 'people' | 'expenses'>[] = [
  { key: 'clips', label: 'Clips', color: PALETTE.purple, area: true },
  { key: 'people', label: 'People', color: PALETTE.blue },
  { key: 'expenses', label: 'Voice expenses', color: PALETTE.green },
];

/** Voice clips per day (area), with people and voice-saved expenses as lines. */
export function VoiceTrend({ points }: { points: VoiceTrendPoint[] }) {
  return <LineTrend points={points} series={SERIES} summary={describe(points)} />;
}

function describe(points: readonly VoiceTrendPoint[]): string {
  if (points.length === 0) return 'Voice clips: no data';
  const total = points.reduce((sum, p) => sum + p.clips, 0);
  const peak = points.reduce((best, p) => (p.clips > best.clips ? p : best), points[0]!);
  return `Voice clips: ${total.toLocaleString('en-IN')} across ${points.length} days, highest ${peak.day} with ${peak.clips.toLocaleString('en-IN')}`;
}
