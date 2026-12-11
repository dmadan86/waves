'use client';

import type { EChartsOption } from 'echarts';
import { useMemo } from 'react';

import type { VoiceTrendPoint } from '@/lib/voiceUsage';

import { ReactEChartsCore } from './echarts-core';
import { PALETTE } from './palette';
import { useChartInk } from './useChartInk';

const SERIES = [
  { key: 'clips', label: 'Clips', color: PALETTE.purple, area: true },
  { key: 'people', label: 'People', color: PALETTE.blue, area: false },
  { key: 'expenses', label: 'Voice expenses', color: PALETTE.green, area: false },
] as const;

/** Voice clips per day (area), with people and voice-saved expenses as lines. */
export function VoiceTrend({ points }: { points: VoiceTrendPoint[] }) {
  const ink = useChartInk();
  const summary = describe(points);

  const option = useMemo<EChartsOption>(() => {
    const every = Math.max(0, Math.ceil(points.length / 8) - 1);
    return {
      grid: { left: 4, right: 12, top: 28, bottom: 0, containLabel: true },
      legend: {
        top: 0,
        right: 0,
        textStyle: { color: ink.label, fontSize: 11 },
        itemWidth: 12,
        itemHeight: 8,
      },
      tooltip: {
        trigger: 'axis',
        backgroundColor: ink.tooltipBg,
        borderColor: ink.tooltipBorder,
        textStyle: { color: ink.ink, fontSize: 12 },
        axisPointer: { type: 'line', lineStyle: { color: ink.line } },
      },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: points.map((p) => p.day.slice(5)),
        axisLine: { lineStyle: { color: ink.line } },
        axisTick: { show: false },
        axisLabel: { color: ink.label, fontSize: 11, interval: every },
      },
      yAxis: {
        type: 'value',
        minInterval: 1,
        splitLine: { lineStyle: { color: ink.grid } },
        axisLabel: { color: ink.label, fontSize: 11 },
      },
      series: SERIES.map((s) => ({
        type: 'line' as const,
        name: s.label,
        smooth: true,
        symbol: 'none',
        data: points.map((p) => p[s.key]),
        lineStyle: { width: 2, color: s.color },
        itemStyle: { color: s.color },
        ...(s.area
          ? {
              areaStyle: {
                color: {
                  type: 'linear' as const,
                  x: 0,
                  y: 0,
                  x2: 0,
                  y2: 1,
                  colorStops: [
                    { offset: 0, color: `${s.color}45` },
                    { offset: 1, color: `${s.color}00` },
                  ],
                },
              },
            }
          : {}),
      })),
    };
  }, [ink, points]);

  return (
    <figure className="echart" role="img" aria-label={summary}>
      <ReactEChartsCore
        option={option}
        style={{ height: 260 }}
        opts={{ renderer: 'svg' }}
        notMerge
      />
      <figcaption className="sr-only">{summary}</figcaption>
    </figure>
  );
}

function describe(points: readonly VoiceTrendPoint[]): string {
  if (points.length === 0) return 'Voice clips: no data';
  const total = points.reduce((sum, p) => sum + p.clips, 0);
  const peak = points.reduce((best, p) => (p.clips > best.clips ? p : best), points[0]!);
  return `Voice clips: ${total.toLocaleString('en-IN')} across ${points.length} days, highest ${peak.day} with ${peak.clips.toLocaleString('en-IN')}`;
}
