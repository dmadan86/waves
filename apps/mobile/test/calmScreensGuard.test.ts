/**
 * Guards for the calm assistant-style screens (behind the `calm_screens` tester flag): each is a
 * variant that reuses the old screen's data and writes, picked by the one `useCalmScreens` hook,
 * with the old screen left in place.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(join(__dirname, p), 'utf8');
const me = read('../src/app/(tabs)/me.tsx');
const today = read('../src/components/calmScreens/PersonalTodayCalm.tsx');
const ask = read('../src/app/personal/ask.tsx');
const askChat = read('../src/components/calmScreens/AskChatCalm.tsx');
const askSheet = read('../src/components/calmScreens/AskSheetCalm.tsx');
const askParts = read('../src/components/calmScreens/AskCalmParts.tsx');
const group = read('../src/app/group/[id]/index.tsx');
const groupCalm = read('../src/components/calmScreens/GroupCalm.tsx');
const kit = read('../src/components/calmScreens/CalmKit.tsx');
const profile = read('../src/app/profile.tsx');
const i18n = read('../src/i18n/index.ts');

describe('Personal Today, calm', () => {
  it('is picked by the one hook and leaves the old Today as it was', () => {
    expect(me).toMatch(/const calm = useCalmScreens\(\)/);
    expect(me).toMatch(/if \(calm\) \{\s*return \(\s*<PersonalTodayCalm/);
    expect(me).toMatch(/<PersonalToday today=\{today\} currency=\{dc\} bare \/>/);
  });
  it('uses the same data and writes as the old Today', () => {
    expect(today).toMatch(/usePersonalLedger\(\)/);
    expect(today).toMatch(/useMonthVerdict\(/);
    expect(today).toMatch(/needsYou\(/);
    expect(today).toMatch(/usePostRecurring\(\)/);
    expect(today).toMatch(/useRentActions\(/);
    expect(today).toMatch(/entryRecord\(/);
    expect(today).toMatch(/<CategorizeSheet/);
  });
  it('reads no personal money from a server', () => {
    expect(today).not.toMatch(/backend|supabase|[a-z]\.from\('/);
  });
  it('draws the header, greeting, figure, week, needs, nudge, voice bar in order (Ask lives in the dock)', () => {
    const order = [
      '<CalmTodayHeader',
      '<SerifText',
      '<WeekBars',
      'k.needsYou',
      '<OwesRow',
      '<CalmVoiceBar',
    ];
    const at = order.map((key) => today.indexOf(key));
    expect(at.every((i) => i > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
  it('takes its figure from the verdict, never a literal', () => {
    expect(today).toMatch(/verdict\.safeToday/);
    expect(today).not.toMatch(/\$\d/);
  });
});

describe('Ask Waves, calm', () => {
  it('the route swaps its view on the hook and keeps one owner of the chat state', () => {
    expect(ask).toMatch(/const calm = useCalmScreens\(\)/);
    expect(ask).toMatch(/\{calm \? \(\s*<AskChatCalm/);
    expect(ask).toMatch(/useAskChat\(/);
    // The old header and composer are still there for everybody else.
    expect(ask).toMatch(/<PlainHeader/);
  });
  it('the full chat has back, earlier chats, the space switcher, suggestions and the composer', () => {
    expect(askChat).toMatch(/t\.common\.back/);
    expect(askChat).toMatch(/t\.askSessions\.title/);
    expect(askChat).toMatch(/<AskSpaceTabs/);
    expect(askChat).toMatch(/<SuggestionChip/);
    expect(askChat).toMatch(/<CalmComposer/);
    expect(askChat).toMatch(/chat\.attachStatement/);
  });
  it('answers are the existing answer card; the sheet shares the same chat session', () => {
    expect(askParts).toMatch(/<AskAnswerCard/);
    expect(askSheet).toMatch(/useAskChat\(\{\}\)/);
    expect(askSheet).toMatch(/visible \? <Body/);
    expect(askSheet).toMatch(/<AiConsentSheet/);
  });
});

describe('Group expenses, calm', () => {
  it('the ledger screen branches on the hook before the photo hero, which stays for everyone else', () => {
    expect(group).toMatch(/const calm = useCalmScreens\(\)/);
    const branch = group.indexOf('if (calm) {');
    const hero = group.indexOf('<GroupHero');
    expect(branch).toBeGreaterThan(0);
    expect(branch).toBeLessThan(hero);
  });
  it('keeps the same tabs, list, menu and settle flow', () => {
    expect(group).toMatch(/top: \(\s*<>\s*<GroupCalmHeader/);
    // No segmented tabs on the calm page: the views are in the ⋮ menu.
    expect(group).toMatch(/section: 'views'/);
    expect(group).toMatch(/menuItems=\{menuItems\}/);
  });
  it('rows say "you lent $715" in colour with no pill, and days head the sections', () => {
    expect(group).toMatch(/calm \? 0 : 7/);
    expect(group).toMatch(/groupLatest/);
    expect(group).toMatch(/version && !calm \?/);
    expect(group).toMatch(/stakeColor/);
  });
  it('states your balance from the ledger as a big serif figure, and masks it when hidden', () => {
    expect(groupCalm).toMatch(/balance=\{ledger\.myBalance\}|balance: bigint/);
    expect(groupCalm).toMatch(/useBalanceHidden\(\)/);
    expect(groupCalm).toMatch(/<SerifText size=\{44\}/);
    expect(groupCalm).not.toMatch(/add-expense/);
  });
});

describe('the kit and the switch', () => {
  it('loads Instrument Serif at run time and falls back to the system face', () => {
    expect(kit).toMatch(/useFonts\(/);
    expect(kit).toMatch(/InstrumentSerif-Regular\.ttf/);
    expect(kit).toMatch(/fontWeight: '700'/);
  });
  it('keeps controls compact: chips 28, buttons and round controls 36', () => {
    expect(kit).toMatch(/height: 28/);
    expect(kit).toMatch(/height: 36/);
    // The round bell/back button is 40 like the mockups; nothing else in the kit is taller than 36.
    expect(kit.match(/height: 4[0-9]/g) ?? []).toHaveLength(1);
  });
  it('the Settings row shows only for assigned testers and is a standard toggle row', () => {
    expect(profile).toMatch(/\.\.\.\(calmSwitch\.available/);
    expect(profile).toMatch(/toggle: \{ value: calmSwitch\.enabled, onChange: calmSwitch\.set \}/);
  });
  it('has the calm strings in all four languages', () => {
    expect(i18n.match(/^ {2}calmScreens: calmScreens(En|Ta|Hi|Ar),$/gm)).toHaveLength(4);
  });
});
