'use client';

import type { EChartsOption } from 'echarts';
import { useMemo } from 'react';

import type { NotifTrendPoint } from '@/lib/notifUsage';

import { ReactEChartsCore } from './echarts-core';
import { PALETTE } from './palette';
import { useChartInk } from './useChartInk';

const SERIES = [
  { key: 'delivered', label: 'Delivered', color: PALETTE.green, area: true },
  { key: 'failed', label: 'Failed with a token', color: PALETTE.red, area: false },
  { key: 'noToken', label: 'No token', color: PALETTE.amber, area: false },
] as const;

/** Pushes per day: delivered (area), with real failures and no-token rows as lines. */
export function NotifTrend({ points }: { points: NotifTrendPoint[] }) {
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

function describe(points: readonly NotifTrendPoint[]): string {
  if (points.length === 0) return 'Pushes: no data';
  const total = (pick: (p: NotifTrendPoint) => number) =>
    points.reduce((sum, p) => sum + pick(p), 0).toLocaleString('en-IN');
  return `Pushes over ${points.length} days: ${total((p) => p.delivered)} delivered, ${total((p) => p.failed)} failed with a token, ${total((p) => p.noToken)} not sent for lack of a token`;
}
