import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Owner ask: Home hero action opens the Friends screen (Groups moved to the tab bar).
describe('Home Remind', () => {
  it('opens the Friends screen', () => {
    const src = readFileSync(join(__dirname, '../src/app/(tabs)/index.tsx'), 'utf8');
    const line = src.split('\n').find((l) => l.includes('onRemind='));
    expect(line).toContain("switchTab('/(tabs)/friends')");
  });
  it('the quick action reads Friends with a people icon, not Remind', () => {
    const qa = readFileSync(join(__dirname, '../src/components/home/HomeQuickActions.tsx'), 'utf8');
    expect(qa).toContain('label: t.friends');
    expect(qa).not.toContain('label: t.people.remind');
  });
});
