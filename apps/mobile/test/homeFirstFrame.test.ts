import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');

// Owner recording: Home flashed an older layout (snapshot body, Settle up + Credits tiles, Review
// tab) for ~2s after the splash, then jumped. The first frame must already be the final layout.
describe('Home first frame', () => {
  const home = read('src/app/(tabs)/index.tsx');
  it('holds the splash while the mirror hydrates', () => {
    expect(home).toMatch(/useColdStartSpace\(\s*!showSkeleton,\s*companyIds,\s*hydrating &&/);
  });
  it('never draws the older snapshot body while hydrating', () => {
    expect(home).toMatch(/showStale = showSkeleton && !hydrating && stored !== null/);
  });
  it('keeps the Credits tile back until the plan is known', () => {
    expect(read('src/components/home/HomeQuickActions.tsx')).toMatch(/!isPaid && !resolving/);
  });
  it('claims "All settled" only once loaded', () => {
    expect(read('src/components/home/CollectPayTiles.tsx')).toMatch(/loading\s*\?\s*null/);
  });
});
