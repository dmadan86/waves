import { describe, expect, it } from 'vitest';

import { delta, mapTop, mapTotals, windows } from '@/lib/gsc';
import { mapPsi, missingToday, type SpeedSnapshot } from '@/lib/psi';
import { clickThrough, fillDays, formatPct, normalise, share } from '@/lib/webStats';

describe('GSC mapping', () => {
  it('maps a totals row and an empty response', () => {
    expect(mapTotals([{ clicks: 12, impressions: 300, ctr: 0.04, position: 8.2 }])).toEqual({
      clicks: 12,
      impressions: 300,
      ctr: 0.04,
      position: 8.2,
    });
    expect(mapTotals(undefined)).toEqual({ clicks: 0, impressions: 0, ctr: 0, position: 0 });
  });

  it('maps dimension rows to labels', () => {
    expect(
      mapTop([{ keys: ['split bills'], clicks: 3, impressions: 90, ctr: 0.033, position: 5 }]),
    ).toEqual([{ label: 'split bills', clicks: 3, impressions: 90, ctr: 0.033, position: 5 }]);
    expect(mapTop(undefined)).toEqual([]);
  });

  it('builds two adjacent 28-day windows ending two days ago', () => {
    expect(windows(new Date('2026-12-07T10:00:00Z'))).toEqual({
      start: '2026-11-08',
      end: '2026-12-05',
      prevStart: '2026-10-11',
      prevEnd: '2026-11-07',
    });
  });

  it('delta is null without a previous value', () => {
    expect(delta(5, 0)).toBeNull();
    expect(delta(15, 10)).toBeCloseTo(0.5);
  });
});

describe('PSI mapping', () => {
  it('maps scores to 0-100, LCP to ms and CLS to 3 places', () => {
    expect(
      mapPsi({
        lighthouseResult: {
          categories: { performance: { score: 0.874 }, accessibility: { score: 1 } },
          audits: {
            'largest-contentful-paint': { numericValue: 2345.6 },
            'cumulative-layout-shift': { numericValue: 0.012345 },
          },
        },
      }),
    ).toEqual({ performance: 87, accessibility: 100, lcpMs: 2346, cls: 0.012 });
  });

  it('gives nulls for a missing audit or score', () => {
    expect(mapPsi({})).toEqual({ performance: null, accessibility: null, lcpMs: null, cls: null });
  });

  it('finds the strategies with no snapshot today', () => {
    const row = (strategy: 'mobile' | 'desktop', day: string): SpeedSnapshot => ({
      day,
      strategy,
      performance: 90,
      accessibility: 90,
      lcpMs: 1,
      cls: 0,
    });
    expect(
      missingToday([row('mobile', '2026-12-07'), row('desktop', '2026-12-06')], '2026-12-07'),
    ).toEqual(['desktop']);
  });
});

describe('traffic helpers', () => {
  it('fills missing days with zero, oldest first', () => {
    const rows = fillDays([{ day: '2026-12-06', views: 4 }], 3, new Date('2026-12-07T12:00:00Z'));
    expect(rows).toEqual([
      { day: '2026-12-05', value: 0 },
      { day: '2026-12-06', value: 4 },
      { day: '2026-12-07', value: 0 },
    ]);
  });

  it('click-through, share and formatting', () => {
    expect(clickThrough(5, 100)).toBe(0.05);
    expect(clickThrough(5, 0)).toBeNull();
    expect(formatPct(0.05)).toBe('5.0%');
    expect(formatPct(null)).toBe('-');
    expect(share(1, 4)).toBe(0.25);
    expect(share(1, 0)).toBe(0);
  });

  it('normalises jsonb counts that arrive as strings', () => {
    const t = normalise({
      views: '10' as unknown as number,
      sources: [{ label: 'reddit', views: '8' as unknown as number, clicks: 2 }],
    });
    expect(t.views).toBe(10);
    expect(t.sources[0]).toEqual({ label: 'reddit', views: 8, clicks: 2 });
    expect(normalise(null).daily).toEqual([]);
  });
});
