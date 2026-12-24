import { describe, expect, it } from 'vitest';

import { CATEGORIES } from '@waves/core';

import {
  RECURRING_CATALOG,
  RECURRING_SECTIONS,
  catalogFor,
  popularFor,
  searchCatalog,
} from '../src/lib/recurringCatalog';

const lum = (hex: string): number => {
  const c = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
};
const contrast = (a: string, b: string): number => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

describe('recurring catalog', () => {
  it('has unique ids, real categories and real sections', () => {
    const ids = RECURRING_CATALOG.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    const cats = new Set<string>(CATEGORIES.map((c) => c.id));
    for (const item of RECURRING_CATALOG) {
      expect(cats.has(item.category), item.id).toBe(true);
      expect(RECURRING_SECTIONS).toContain(item.section);
      expect(item.mark || item.icon, item.id).toBeTruthy();
    }
  });

  it('keeps every tile readable', () => {
    for (const item of RECURRING_CATALOG) {
      expect(contrast(item.color, item.fg ?? '#FFFFFF'), item.id).toBeGreaterThanOrEqual(3);
    }
  });

  it('filters by region', () => {
    const inIds = catalogFor('in').map((i) => i.id);
    expect(inIds).toContain('jiohotstar');
    expect(inIds).not.toContain('hulu-tv');
    expect(catalogFor('US').map((i) => i.id)).toContain('hulu-tv');
    expect(catalogFor(null).map((i) => i.id)).not.toContain('jiohotstar');
    expect(catalogFor(null).map((i) => i.id)).toContain('netflix');
  });

  it('searches names and aliases', () => {
    expect(searchCatalog('IN', 'hotstar').map((i) => i.id)).toEqual(['jiohotstar']);
    expect(searchCatalog('US', 'hotstar')).toEqual([]);
    expect(searchCatalog('US', 'NETFL').map((i) => i.id)).toEqual(['netflix']);
  });

  it('gives 12 popular tiles for each market and a default', () => {
    for (const r of ['IN', 'US', 'GB', 'AE', 'AU', 'FR', null]) {
      expect(popularFor(r), String(r)).toHaveLength(12);
    }
  });
});
