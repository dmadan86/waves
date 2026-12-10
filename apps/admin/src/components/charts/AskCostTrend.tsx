'use client';

import type { EChartsOption } from 'echarts';
import { useMemo } from 'react';

import { ReactEChartsCore } from './echarts-core';
import { PALETTE } from './palette';
import { useChartInk } from './useChartInk';

export interface AskCostTrendPoint {
  day: string;
  /** Model cost that day, in major units of `currency`. */
  cost: number;
  /** Share of the day's questions the model answered, 0..100; null on a day with none. */
  aiPct: number | null;
}

/**
 * Daily model cost (area, left axis) against the share of questions that went
 * to the model (line, right axis). The two move together when the phone stops
 * answering something; cost alone rising with a flat share means more people,
 * not a reader gap.
 */
export function AskCostTrend({
  points,
  currency,
}: {
  points: AskCostTrendPoint[];
  currency: string;
}) {
  const ink = useChartInk();
  const summary = describe(points, currency);

  const option = useMemo<EChartsOption>(() => {
    const every = Math.max(0, Math.ceil(points.length / 8) - 1);
    return {
      grid: { left: 4, right: 4, top: 28, bottom: 0, containLabel: true },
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
      yAxis: [
        {
          type: 'value',
          name: currency,
          nameTextStyle: { color: ink.label, fontSize: 11 },
          splitLine: { lineStyle: { color: ink.grid } },
          axisLabel: { color: ink.label, fontSize: 11 },
        },
        {
          type: 'value',
          min: 0,
          max: 100,
          splitLine: { show: false },
          axisLabel: { color: ink.label, fontSize: 11, formatter: '{value}%' },
        },
      ],
      series: [
        {
          type: 'line',
          name: 'Model cost',
          smooth: true,
          symbol: 'none',
          yAxisIndex: 0,
          data: points.map((p) => Number(p.cost.toFixed(4))),
          lineStyle: { width: 2, color: PALETTE.purple },
          itemStyle: { color: PALETTE.purple },
          areaStyle: {
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: `${PALETTE.purple}45` },
                { offset: 1, color: `${PALETTE.purple}00` },
              ],
            },
          },
        },
        {
          type: 'line',
          name: 'AI share',
          smooth: true,
          symbol: 'none',
          yAxisIndex: 1,
          connectNulls: false,
          data: points.map((p) => (p.aiPct === null ? null : Math.round(p.aiPct))),
          lineStyle: { width: 2, color: PALETTE.amber },
          itemStyle: { color: PALETTE.amber },
        },
      ],
    };
  }, [currency, ink, points]);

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

function describe(points: readonly AskCostTrendPoint[], currency: string): string {
  if (points.length === 0) return 'Ask model cost: no data';
  const total = points.reduce((sum, p) => sum + p.cost, 0);
  const peak = points.reduce((best, p) => (p.cost > best.cost ? p : best), points[0]!);
  return `Ask model cost: ${total.toFixed(2)} ${currency} across ${points.length} days, highest ${peak.day} with ${peak.cost.toFixed(2)}`;
}
