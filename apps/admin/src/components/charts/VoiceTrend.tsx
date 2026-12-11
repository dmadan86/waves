'use client';

import type { VoiceTrendPoint } from '@/lib/voiceUsage';

import { LineTrend, type LineSeries } from './LineTrend';
import { PALETTE } from './palette';

export interface TrendLabels {
  clips: string;
  people: string;
  expenses: string;
  /** What the area counts, for the screen-reader summary. */
  noun: string;
}

const VOICE_LABELS: TrendLabels = {
  clips: 'Clips',
  people: 'People',
  expenses: 'Voice expenses',
  noun: 'Voice clips',
};

/**
 * Voice clips per day (area), with people and voice-saved expenses as lines.
 * `labels` renames the three series, so the watch and widget trends reuse it.
 */
export function VoiceTrend({
  points,
  labels = VOICE_LABELS,
}: {
  points: VoiceTrendPoint[];
  labels?: TrendLabels;
}) {
  const series: readonly LineSeries<'clips' | 'people' | 'expenses'>[] = [
    { key: 'clips', label: labels.clips, color: PALETTE.purple, area: true },
    { key: 'people', label: labels.people, color: PALETTE.blue },
    { key: 'expenses', label: labels.expenses, color: PALETTE.green },
  ];
  return <LineTrend points={points} series={series} summary={describe(points, labels.noun)} />;
}

function describe(points: readonly VoiceTrendPoint[], noun: string): string {
  if (points.length === 0) return `${noun}: no data`;
  const total = points.reduce((sum, p) => sum + p.clips, 0);
  const peak = points.reduce((best, p) => (p.clips > best.clips ? p : best), points[0]!);
  return `${noun}: ${total.toLocaleString('en-IN')} across ${points.length} days, highest ${peak.day} with ${peak.clips.toLocaleString('en-IN')}`;
}
