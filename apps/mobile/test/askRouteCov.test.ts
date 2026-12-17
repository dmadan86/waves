import { describe, expect, it } from 'vitest';
import {
  baseQuery,
  findGroupName,
  intentOf,
  nearestChips,
  readQuestion,
  routeAsk,
} from '../src/lib/ask/route';

describe('Ask on-device router', () => {
  const today = '2026-12-17';
  it('builds a default query and matches the longest whole group name', () => {
    expect(baseQuery(today).periodKey).toBe('thisMonth');
    expect(findGroupName('spent in Goa Trip', ['Goa', 'Goa Trip'])).toBe('Goa Trip');
    expect(findGroupName('spend in my team', ['tea'])).toBeNull();
  });
  it('routes known questions locally and leaves comparisons to the model', () => {
    expect(readQuestion('how much did I spend today', today)).not.toBeNull();
    expect(routeAsk('how much did I spend today', { today }).source).toBe('phone');
    expect(routeAsk('this month vs last month', { today })).toEqual({ source: 'ai' });
    expect(routeAsk('something completely obscure', { today })).toEqual({ source: 'ai' });
  });
  it('maps spend metrics to intents and ranks nearest chips stably', () => {
    expect(intentOf({ kind: 'spend', query: { metric: 'max' } } as never)).toBe('biggest');
    const catalog = [
      { key: 'where', label: 'Where' },
      { key: 'month', label: 'Month' },
      { key: 'other', label: 'Other' },
    ] as never[];
    expect(nearestChips('where did it go', catalog, 1)).toEqual([catalog[0]]);
    expect(nearestChips('nothing matches', catalog)).toHaveLength(2);
  });
});
