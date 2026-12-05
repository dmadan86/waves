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
  it('Home actions are hero pills (Settle up · Remind · Add expense · More); the Groups page leads with Friends', () => {
    const qa = readFileSync(join(__dirname, '../src/components/home/HomeQuickActions.tsx'), 'utf8');
    expect(qa).toContain('label: t.newGroup');
    expect(qa).toContain('leadWithFriends');
    expect(qa).toContain('t.homeDash.pillRemind');
    const home = readFileSync(join(__dirname, '../src/app/(tabs)/index.tsx'), 'utf8');
    expect(home).toMatch(/<HomeQuickActions\s+pills/);
    const groups = readFileSync(join(__dirname, '../src/app/groups.tsx'), 'utf8');
    expect(groups).toContain('leadWithFriends');
  });
});
