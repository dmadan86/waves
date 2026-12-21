import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');

// Owner recording: Home flashed an older layout (snapshot body, Settle up + Credits tiles, Review
// tab) for ~2s after the splash, then jumped. The first frame must already be the final layout.
describe('Home first frame', () => {
  const home = read('src/app/(tabs)/index.tsx');
  it('holds the splash while the mirror hydrates, unless the stored frame paints', () => {
    expect(home).toMatch(
      /useColdStartSpace\(\s*coldStartReady,\s*companyIds,\s*hydrating && !hydrateGaveUp && !showStale/,
    );
    expect(home).toMatch(
      /coldStartReady = !showSkeleton \|\| \(showStale && stored\.companyIds\.length === 0\)/,
    );
  });
  it('paints the stored frame in the live layout while hydrating (own account only)', () => {
    expect(home).toMatch(/showStale = paintsStored\(stored, viewerId, showSkeleton\)/);
    expect(home).toContain("startupMark('homeSnapshotPainted')");
  });
  it("puts Credits in Settle up's slot for Free (Pro keeps Settle up); Settle up stays in All actions", () => {
    const qa = read('src/components/home/HomeQuickActions.tsx');
    expect(qa).toContain('useHeroCreditsAction');
    expect(qa.match(/key: 'credits'/g)?.length).toBe(2);
    expect(qa.match(/key: 'settle'/g)?.length).toBe(2);
    expect(qa.match(/credits\s*\? \[/g)?.length).toBe(2);
    const hook = read('src/lib/useHeroCreditsAction.tsx');
    expect(hook).toMatch(/!isPaid && !resolving/);
    expect(hook).toContain('homeCredits: true');
    expect(read('src/app/(tabs)/friends.tsx')).toContain('useHeroCreditsAction');
    expect(read('src/lib/allActions.ts')).toContain("tile('credits'");
    expect(read('src/lib/allActions.ts')).toContain("tile('settleUp'");
  });
  it('claims "All settled" only once loaded', () => {
    expect(read('src/components/home/CollectPayTiles.tsx')).toMatch(/loading\s*\?\s*null/);
  });
});
