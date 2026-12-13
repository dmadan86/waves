/**
 * Guards for calm screens, part 2 (behind the `calm_screens` tester flag): the full Today, the
 * Family home and the group overview's payment plan. Each is picked by the one `useCalmScreens`
 * hook and leaves the old screen in place; Family is built from the same pieces as Personal.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(join(__dirname, p), 'utf8');
const today = read('../src/components/calmScreens/PersonalTodayCalm.tsx');
const family = read('../src/components/calmScreens/FamilyCalm.tsx');
const sections = read('../src/components/calmScreens/CalmSections.tsx');
const household = read('../src/components/household/HouseholdScreen.tsx');
const me = read('../src/app/(tabs)/me.tsx');
const group = read('../src/app/group/[id]/index.tsx');
const groupCalm = read('../src/components/calmScreens/GroupCalm.tsx');
const strings = read('../src/i18n/calmScreens.ts');

describe('Personal Today, full page', () => {
  it('keeps the old Today when the hook is off', () => {
    expect(me).toMatch(/if \(calm\) \{\s*return \(\s*<PersonalTodayCalm/);
    expect(me).toMatch(/<PersonalToday today=\{today\} currency=\{dc\} bare \/>/);
  });
  it('draws the sections below the fold from the shared pieces, before the voice bar', () => {
    const order = [
      'k.needsYou',
      '<MonthCard',
      '<ComingUpStrip',
      '<CalmTiles',
      '<TodayGoals',
      '<ActivityCard',
    ];
    const at = order.map((key) => today.indexOf(key));
    expect(at.every((i) => i > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    // The say-it card follows the needs, or closes the page when there are none.
    expect(today.match(/<CalmVoiceBar/g)).toHaveLength(2);
  });
  it('computes from the on-device ledger and the forecast, never a server', () => {
    expect(today).toMatch(/ledgerIncomeAndBills\(/);
    expect(today).toMatch(/billRows\(/);
    expect(today).toMatch(/useForecast\(\)/);
    expect(today).toMatch(/useForecastEnabled\(\)/);
    expect(today).not.toMatch(/backend|supabase|[a-z]\.from\('/);
  });
  it('shows no month-end card without an income to measure against', () => {
    expect(today).toMatch(/verdict\.projection !== null && income > 0n/);
  });
});

describe('Family, calm', () => {
  it('the household overview swaps on the hook and keeps the old overview', () => {
    expect(household).toMatch(/const calm = useCalmScreens\(\)/);
    const branch = household.indexOf('if (calm) {');
    const old = household.indexOf('<DashboardScreen\n        extraBottom');
    expect(branch).toBeGreaterThan(0);
    expect(branch).toBeLessThan(old);
    expect(household).toMatch(/<FamilyCalm/);
  });
  it('looks like Personal: the same figure, bars, month card, tiles, voice bar', () => {
    for (const piece of [
      '<CalmFigure',
      '<WeekBars',
      '<MonthCard',
      '<CalmTiles',
      '<ComingUpStrip',
      '<ActivityCard',
      '<CalmVoiceBar',
    ])
      expect(family).toContain(piece);
    expect(family).toMatch(/<HouseholdTabHeader/);
  });
  it('works like Personal: the screen keeps its writes, needs and reminders', () => {
    expect(family).toMatch(/\{scope\.needs\}/);
    expect(family).toMatch(/<RemindersRow/);
    expect(household).toMatch(/overlays=\{categorize\}/);
    expect(household).toMatch(/onBell=\{go\(pick\(buttons, 'bell'\)\)\}/);
  });
  it('reads no money from a server', () => {
    expect(family).not.toMatch(/backend|supabase|[a-z]\.from\('/);
  });
});

describe('Group overview, calm', () => {
  it('adds the payment plan to the same calm screen, not a second one', () => {
    expect(group).toMatch(/<GroupCalmPlan/);
    expect(group.indexOf('<GroupCalmBalance')).toBeLessThan(group.indexOf('<GroupCalmPlan'));
    expect(group.match(/<GroupCalmHeader/g)).toHaveLength(1);
  });
  it('takes the plan from the settle flow and records through the Balances tab', () => {
    expect(group).toMatch(/settleFlow\.split\.owesMe/);
    expect(group).toMatch(/settleFlow\.split\.iOwe/);
    expect(group).toMatch(/onRecord=\{\(\) => setTab\(Tab\.Balances\)\}/);
    expect(groupCalm).toMatch(/useBalanceHidden\(\)/);
  });
});

describe('the shared sections', () => {
  it('stay compact and use the standard components', () => {
    expect(sections).toMatch(/<CalmLabel/);
    expect(sections).toMatch(/StandardCard/);
    expect(sections).toMatch(/<ListRow/);
  });
  it('the new strings exist in all four languages and the interface', () => {
    expect(strings.match(/^ {2}todayMonthBy: /gm)).toHaveLength(5);
    expect(strings.match(/^ {2}familyTitle: /gm)).toHaveLength(5);
    expect(strings.match(/^ {2}groupPlanRecord: /gm)).toHaveLength(5);
  });
});
