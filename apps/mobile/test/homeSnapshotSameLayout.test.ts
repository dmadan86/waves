import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(join(__dirname, '..', 'src', p), 'utf8');

describe('stored Home frame uses the live layout', () => {
  const home = read('app/(tabs)/index.tsx');
  const grid = read('components/home/HomeSpaces.tsx');

  it('renders the same SpacesGrid for live and stored data', () => {
    expect(home.match(/<SpacesGrid/g)).toHaveLength(1);
    expect(home).toContain('stored={showStale && stored ? stored : undefined}');
    expect(home).not.toContain('<HomeSnapshotView');
  });

  it('keeps the section order: Ask under the hero, needs, groups, then your month', () => {
    const order = [
      '<AskCard',
      'newUser ? null : middle',
      'sections.map',
      'title={h.thisMonthYou}',
      '<HomeSpendingCard',
    ];
    expect(grid.match(/<AskCard/g)).toHaveLength(1);
    const idx = order.map((s) => grid.indexOf(s));
    expect(idx.every((i) => i >= 0)).toBe(true);
    expect([...idx].sort((a, b) => a - b)).toEqual(idx);
  });

  it('never saves the stored frame back over itself', () => {
    expect(home).toContain('if (showStale) return;');
  });
});

describe('Ask Waves sits right under the hero on every space', () => {
  it('Personal/Family/Couple: AskCard follows the VerdictCard, before everything else', () => {
    const today = read('components/personal/PersonalToday.tsx');
    expect(today.match(/<AskCard/g)).toHaveLength(1);
    const ask = today.indexOf('<AskCard');
    const hero = today.indexOf('<VerdictCard');
    expect(hero).toBeGreaterThan(0);
    expect(ask).toBeGreaterThan(hero);
    // Nothing but the hero card sits between the hero and Ask.
    const between = today.slice(hero, ask).match(/<[A-Z][A-Za-z]*/g) ?? [];
    expect(between.filter((t) => !['<VerdictCard', '<ForecastHomeCard'].includes(t))).toEqual([]);
  });
});
