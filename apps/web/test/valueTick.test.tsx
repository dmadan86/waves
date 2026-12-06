import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';

import { rollDirection, ValueTick } from '../src/components/ValueTick';

describe('rollDirection', () => {
  it.each([
    ['1', '2', 'up'],
    ['2', '1', 'down'],
    ['₹2,000', '₹2,000', 'none'],
    ['−₹1.25', '−₹2.50', 'down'],
    ['₹1,234.50', '₹2,000', 'up'],
    ['unknown', '₹2.00', 'none'],
  ] as const)('compares %s and %s as %s', (prev, next, expected) => {
    expect(rollDirection(prev, next)).toBe(expected);
  });
});

it('renders the initial value without a roll direction', () => {
  const html = renderToString(<ValueTick text="₹1,234.50" />);
  expect(html).toContain('data-roll="none"');
  expect(html).toContain('₹1,234.50');
});
