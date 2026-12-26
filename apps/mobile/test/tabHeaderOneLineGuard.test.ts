import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Owner: a tab header is one compact line; the title never wraps and a subtitle
// is never squeezed by the buttons beside it. The tab name already says it.
const read = (p: string): string => readFileSync(join(__dirname, '../src', p), 'utf8');

describe('scenic tab headers stay on one line', () => {
  it('Groups draws no subtitle and a one-line title', () => {
    const src = read('app/(tabs)/groups.tsx');
    expect(src).not.toContain('groupsSubtitle');
    expect(src).toMatch(/numberOfLines=\{1\}[\s\S]{0,400}\{t\.groupsTitle\}/);
  });
  it('Friends and the Home dashboard header never wrap title or subtitle', () => {
    expect(read('app/(tabs)/friends.tsx')).toMatch(
      /numberOfLines=\{1\}[\s\S]{0,120}\{t\.friends\}/,
    );
    const header = read('components/dashboard/DashboardHeader.tsx');
    expect(header).not.toMatch(/numberOfLines=\{[2-9]\}/);
  });
});
