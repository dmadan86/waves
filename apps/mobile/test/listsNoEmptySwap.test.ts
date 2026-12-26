/**
 * Sentry WAVES-2N family: Fabric on Android crashes ("addViewAt ... already has a parent") when a
 * screen swaps an empty/loading branch for a recycling FlashList, or a list header swaps its
 * children, in the commit the first row lands. These lists keep one stable FlashList and show
 * loading/empty through `ListEmptyComponent`.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (p: string): string => readFileSync(join(__dirname, '../src/app', p), 'utf8');

describe('first-row list swaps', () => {
  it.each(['(tabs)/groups.tsx', '(tabs)/friends.tsx', 'group/[id]/month.tsx'])(
    '%s uses ListEmptyComponent',
    (p) => expect(read(p)).toContain('ListEmptyComponent='),
  );
  it('month does not branch on isLoading around the list', () => {
    expect(read('group/[id]/month.tsx')).not.toMatch(/expenses\.isLoading \? \(\s*<>/);
  });
  it('groups and friends headers no longer hold the skeleton or empty state', () => {
    const g = read('(tabs)/groups.tsx');
    expect(g).not.toContain('{loading ? (\n                  <View style={{ paddingTop');
    const f = read('(tabs)/friends.tsx');
    expect(f).not.toMatch(
      /people\.isLoading \? \(\s*<View style=\{\{ paddingTop: theme\.spacing\.lg \}\}>\s*<PeopleSkeleton/,
    );
  });
});
