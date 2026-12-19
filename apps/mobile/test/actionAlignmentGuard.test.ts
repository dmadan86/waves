import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { MIN_LABEL_SCALE, sharedLabelScale } from '../../../packages/ui/src/labelFit';

// Rows of actions and tabs put an icon above a label, and the row has to read as
// two straight lines. The ways they went out of line: a taller primary glyph
// pushing its own label down, one label shrunk to fit on its own (smaller than
// its neighbours, and on Android a shorter box that moved its icon), centred
// columns lifting the icon of any column whose label wraps, and the selected tab
// scaling up about its centre. These pin the fixes.
const src = (p: string) => readFileSync(join(__dirname, '..', 'src', p), 'utf8');
const ui = (p: string) =>
  readFileSync(join(__dirname, '..', '..', '..', 'packages/ui/src', p), 'utf8');

describe('dashboard action row (Home, Personal, company)', () => {
  const s = src('components/dashboard/DashboardActions.tsx');

  it('is the row Home uses', () => {
    expect(src('components/home/HomeQuickActions.tsx')).toContain('<DashboardActions');
  });

  it('gives every icon the same box, the filled circle exactly its height', () => {
    expect(s).toContain('export const ICON_SLOT');
    expect(s).toMatch(/width: ICON_SLOT,\s*height: ICON_SLOT,/);
    expect(s).toContain('borderRadius: ICON_SLOT / 2');
  });

  it('never shrinks one label alone; long labels wrap, every column alike', () => {
    expect(s).not.toContain('adjustsFontSizeToFit');
    expect(s).toContain('numberOfLines={LABEL_LINES}');
  });

  it('aligns columns to the top with no gap, so widths are equal and a wrap lifts nothing', () => {
    expect(s).toContain("alignItems: 'flex-start'");
    expect(s).toContain('gap={0}');
    expect(s).toContain('minHeight: MIN_TARGET');
  });
});

describe('bottom tab bar', () => {
  const bar = ui('components/PillTabBar.tsx');
  const app = src('components/AppTabBar.tsx');

  it('selection is a filled circle and colour, never size or position', () => {
    expect(app).not.toMatch(/scale: 1 \+ focus/);
    expect(bar).not.toContain('adjustsFontSizeToFit');
    expect(bar).toContain("backgroundColor: focused ? theme.color.brandSoft : 'transparent'");
    expect(bar).toContain('accessibilityState={{ selected: focused }}');
  });

  it('keeps the badge out of the flow, on the trailing corner', () => {
    const badge = bar.slice(bar.indexOf('{item.badge ? ('));
    expect(badge.slice(0, 400)).toContain("position: 'absolute'");
    expect(badge.slice(0, 400)).toContain('end: ');
  });
});

describe('sharedLabelScale', () => {
  it('keeps full size when every label fits', () => {
    expect(sharedLabelScale([30, 40, 52], 60)).toBe(1);
  });

  it('shrinks the whole row by what its widest label needs', () => {
    expect(sharedLabelScale([40, 80], 60)).toBe(0.75);
  });

  it('rounds down, so the widest label never rounds back into an overflow', () => {
    const scale = sharedLabelScale([70], 60);
    expect(scale).toBe(0.85);
    expect(70 * scale).toBeLessThanOrEqual(60);
  });

  it('stops at the floor; past it a label ellipsizes', () => {
    expect(sharedLabelScale([300], 60)).toBe(MIN_LABEL_SCALE);
  });

  it('ignores labels not measured yet, and a bar not laid out yet', () => {
    expect(sharedLabelScale([0, 0], 60)).toBe(1);
    expect(sharedLabelScale([100], 0)).toBe(1);
  });
});
