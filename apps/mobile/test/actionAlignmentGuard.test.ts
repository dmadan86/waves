import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Rows and grids of actions put an icon above a label. Two ways they went out of
// line: a taller primary glyph pushing its own label down (Home's Add expense),
// and centred tiles lifting the icon of any tile whose label wraps. These pin the
// fixes so the rows stay on one line.
const src = (p: string) => readFileSync(join(__dirname, '..', 'src', p), 'utf8');

describe('action rows keep their icons and labels in line', () => {
  it('the dashboard action row (Home, Personal, company) gives every icon the same slot', () => {
    expect(src('components/home/HomeQuickActions.tsx')).toContain('<DashboardActions');
    const s = src('components/dashboard/DashboardActions.tsx');
    expect(s).toContain('export const ICON_SLOT');
    expect(s).toMatch(/width: ICON_SLOT,\s*height: ICON_SLOT,/);
    expect(s).toContain('adjustsFontSizeToFit');
  });

  it('tiles stack from the top, never centred', () => {
    const row = src('components/home/QuickActionsRow.tsx');
    expect(row).toMatch(
      /minHeight: 68,\s*alignItems: 'center',[\s\S]{0,200}justifyContent: 'flex-start'/,
    );
    const grid = src('components/standard/ActionGrid.tsx');
    const tile = grid.slice(grid.indexOf('tile: {'), grid.indexOf('disc:'));
    expect(tile).toContain("justifyContent: 'flex-start'");
    expect(tile).not.toContain("justifyContent: 'center'");
  });
});
