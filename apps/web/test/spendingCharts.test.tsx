import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import {
  AllocationFlow,
  DayBars,
  Heatmap,
  LineCompareChart,
  Sparkline,
  flowBands,
  linePoints,
} from '../src/components/SpendingDashboardCharts';

describe('chart helpers', () => {
  it('maps line values to finite coordinates and handles empty data', () => {
    expect(linePoints([0, 5, 10], 100, 20, 10)).toBe('0,20 50,10 100,0');
    expect(linePoints([], 100, 20, 1)).toBe('');
  });
  it('allocates flow heights proportionally and safely for all zeroes', () => {
    expect(flowBands([1, 1], 20, 2)).toEqual([
      { y: 0, h: 9 },
      { y: 11, h: 9 },
    ]);
    expect(flowBands([0, 0], 20, 2)).toEqual([
      { y: 0, h: 0 },
      { y: 2, h: 0 },
    ]);
  });
});

it('renders an accessible line chart with keyboard focus and description', () => {
  const html = renderToString(
    <LineCompareChart
      title="Spending"
      description="Compared over time"
      current={[{ x: 0, y: 0 }]}
      previous={[]}
      yMax={0}
      xLabels={[]}
      yLabels={[]}
      currentName="Current"
      previousName="Previous"
    />,
  );
  expect(html).toContain('aria-label="Spending"');
  expect(html).toContain('Compared over time');
  expect(html).toContain('tabindex="0"');
  expect(html).not.toMatch(/NaN|Infinity/);
});
it('renders allocation labels and stays finite for zero values', () => {
  const html = renderToString(
    <AllocationFlow
      parts={[{ key: 'food', label: 'Food', formatted: '$0', value: 0, color: 'red' }]}
      sourceLabel="Income"
      ariaLabel="Allocation"
    />,
  );
  expect(html).toContain('aria-label="Allocation"');
  expect(html).toContain('Food');
  expect(html).not.toMatch(/NaN|Infinity/);
});
it('renders day bars and only adds a limit when supplied', () => {
  const base = { days: [{ key: 'a', label: 'Mon', formatted: '$3', value: 3 }], ariaLabel: 'Days' };
  expect(renderToString(<DayBars {...base} />)).not.toContain('Limit');
  expect(renderToString(<DayBars {...base} limit={{ value: 2, label: 'Limit' }} />)).toContain(
    'Limit',
  );
});
it('renders a labelled heatmap and sparkline without invalid coordinates', () => {
  const html = renderToString(
    <>
      <Heatmap cells={[]} ariaLabel="Activity" />
      <Sparkline points={[]} />
    </>,
  );
  expect(html).toContain('aria-label="Activity"');
  expect(html).not.toMatch(/NaN|Infinity/);
});
