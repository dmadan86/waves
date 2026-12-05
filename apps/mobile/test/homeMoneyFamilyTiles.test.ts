import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { familyTileHref } from '@/lib/homeTiles';

describe('Home My money + Family tiles', () => {
  it('Family opens the one family space, or the groups list when there are several', () => {
    expect(familyTileHref([])).toBeNull();
    expect(familyTileHref(['c1'])).toBe('/group/c1');
    expect(familyTileHref(['c1', 'h2'])).toBe('/groups');
  });

  it('no separate Family or Cash tile: family rows lead Groups; savings/investments are quiet links', () => {
    const src = readFileSync(join(__dirname, '../src/components/home/HomeSpaces.tsx'), 'utf8');
    expect(src).not.toContain('<FamilyTile');
    expect(src).not.toContain('<MoneyTile');
    expect(src).toContain('<MoneyLink');
    expect(src).not.toMatch(/title:\s*h\.family,\s*rows:\s*family/);
  });
});
