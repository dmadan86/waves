import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { i18nSource } from './support/i18nSource';

const read = (p: string) => readFileSync(join(__dirname, p), 'utf8');
const me = read('../src/app/(tabs)/me.tsx');
const today = read('../src/components/personal/PersonalToday.tsx');
const i18n = i18nSource();

describe('Personal Today screen', () => {
  it('is the dashboard header (Personal name, bell, mic, ⋮ from the Personal header) plus the Today body', () => {
    const header = read('../src/components/personal/PersonalTabHeader.tsx');
    // Personal's Home wears Home's dashboard (owner, 2026-12-10); its bell, mic and menu
    // are the same ones every other Personal tab's header carries.
    // The dashboard row is shared with every Personal bar tab (usePersonalDashboardHeader).
    expect(me).toMatch(/usePersonalDashboardHeader\(/);
    expect(header).toMatch(/<DashboardHeader/);
    expect(header).toMatch(/usePersonalHeader\(\)/);
    expect(me).not.toMatch(/<CalmHeader/);
    expect(me).toMatch(/<PersonalToday /);
    expect(header).toMatch(/<SpacePill/);
    expect(header).toMatch(/icon="notifications-outline"/);
    expect(header).toMatch(/icon="mic-outline"/);
    expect(header).toMatch(/icon="ellipsis-vertical"/);
  });
  it('lays out the period switch, summary, done, one Needs-you card, nudge, then the list', () => {
    const order = ['<PeriodSwitch', '<DoneLine', '<NeedsYouCard', '<NudgeRow'];
    const at = order.map((k) => today.indexOf(k));
    expect(at.every((i) => i > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
  it('uses the locale first weekday, the existing picker, the same writes and a calm empty state', () => {
    expect(today).toMatch(/WEEK_START/);
    expect(today).toMatch(/<CategoryPicker/);
    expect(today).toMatch(/entryRecord\(/);
    expect(today).toMatch(/usePostRecurring/);
    // An empty Needs list draws nothing, not an "all set" heading.
    expect(today).not.toMatch(/c\.allSet/);
    expect(today).toMatch(/visibleNeeds\(items, expanded\)/);
  });
  it('has every calm string in all four languages', () => {
    expect(i18n.match(/^ {2}calm: \{/gm)).toHaveLength(5);
    expect(i18n.match(/^ {4}needsTitle: /gm)).toHaveLength(5);
  });
});
