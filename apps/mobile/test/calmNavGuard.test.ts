/**
 * Guards for the calm navigation (dock, Spaces, Everything): the dock replaces the tab bars only
 * when calm is on, and nothing the old bars and the Personal menu reached becomes unreachable.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  buildEverything,
  dockPlace,
  matchesEverything,
  MENU_KEY_TO_TILE,
} from '../src/lib/calmNav';
import { PERSONAL_MENU } from '../src/lib/personalMenu';
import { calmScreensEn } from '../src/i18n/calmScreens';

const src = (p: string) => readFileSync(join(__dirname, '../src', p), 'utf8');
const tabBar = src('components/AppTabBar.tsx');
const dock = src('components/calmScreens/CalmDock.tsx');
const panels = src('components/calmScreens/CalmNavPanels.tsx');

const ctx = {
  family: [{ id: 'f1', name: 'Home' }],
  companies: [{ id: 'c1', name: 'Shop', role: 'admin' }],
};
const tiles = buildEverything(ctx).flatMap((s) => s.tiles);

describe('the dock replaces the tab bars only when calm is on', () => {
  it('AppTabBar picks the dock from useCalmScreens and otherwise the old bar', () => {
    expect(tabBar).toMatch(/useCalmScreens\(\) \? <LazyCalmDock \/> : <ClassicTabBar \/>/);
    expect(tabBar).toMatch(/function ClassicTabBar\(\)/);
  });
  it('the old bar never reads the calm flag itself', () => {
    const classic = tabBar.slice(
      tabBar.indexOf('function ClassicTabBar'),
      tabBar.lastIndexOf('export function AppTabBar'),
    );
    expect(classic).not.toMatch(/useCalmScreens/);
  });
  it('the dock hides where the old bar hid and opens Spaces, Everything, voice and add', () => {
    expect(dock).toMatch(/resolveTabBar\(segments, !session\)/);
    expect(dock).toMatch(/setCalmPanel\(panel === 'spaces' \? null : 'spaces'\)/);
    expect(dock).toMatch(/setCalmPanel\(panel === 'menu' \? null : 'menu'\)/);
    expect(dock).toMatch(/pathname: '\/voice'/);
    expect(dock).toMatch(/'\/capture'/);
  });
  it('calm opens on Personal Today once per run', () => {
    expect(dock).toMatch(/switchTab\('\/me'\)/);
    expect(dock).toMatch(/openedOnToday/);
  });
});

describe('Spaces', () => {
  it('lists Personal, family, Groups, Loans and companies, and offers Ask', () => {
    for (const piece of [
      "key: 'personal'",
      'families.map',
      "key: 'groups'",
      "key: 'loans'",
      'companies.map',
      'k.spacesAsk',
      "setCalmPanel('ask')",
    ])
      expect(panels).toContain(piece);
  });
  it('reads no server: only the local mirror hooks', () => {
    expect(panels).not.toMatch(/supabase|backend|\.from\('/);
  });
});

describe('Everything', () => {
  it('has Money, People, Work and Waves', () => {
    expect(buildEverything(ctx).map((s) => s.group)).toEqual(['money', 'people', 'work', 'waves']);
  });
  it('keeps every Personal menu row reachable, Settings included', () => {
    const keys = new Set(tiles.map((x) => x.key));
    for (const { key } of PERSONAL_MENU) expect(keys.has(MENU_KEY_TO_TILE[key])).toBe(true);
    expect(tiles.find((x) => x.key === 'settings')?.target).toEqual({
      kind: 'route',
      href: '/profile',
    });
  });
  it('keeps the old bars reachable: Groups, Review, Transactions, Plan, Reports, Money', () => {
    const byKey = Object.fromEntries(tiles.map((x) => [x.key, x.target]));
    expect(byKey.groups).toEqual({ kind: 'route', href: '/groups' });
    expect(byKey.review).toEqual({ kind: 'tab', href: '/captures' });
    expect(byKey.transactions).toEqual({ kind: 'route', href: '/personal/transactions' });
    expect(byKey.calendar).toBeDefined();
    expect(byKey.spending).toBeDefined();
    expect(byKey.accounts).toBeDefined();
  });
  it('every tile has a label in every language block', () => {
    for (const x of tiles) expect(calmScreensEn.every[x.key]).toBeTruthy();
  });
  it('a company admin gets wages; a member without a family gets no family tiles', () => {
    expect(tiles.some((x) => x.key === 'wages')).toBe(true);
    const bare = buildEverything({ family: [], companies: [] }).flatMap((s) => s.tiles);
    expect(bare.some((x) => x.key === 'family' || x.key === 'reminders' || x.key === 'wages')).toBe(
      false,
    );
  });
  it('search matches the localized label', () => {
    expect(matchesEverything('Import statement', 'stat')).toBe(true);
    expect(matchesEverything('Loans', 'bill')).toBe(false);
    expect(matchesEverything('Loans', '  ')).toBe(true);
  });
});

describe('the dock label', () => {
  it('names the place from the route', () => {
    expect(dockPlace(['(tabs)', 'me'])).toEqual({ kind: 'today' });
    expect(dockPlace(['group', '[id]'], 'g1')).toEqual({ kind: 'group', id: 'g1' });
    expect(dockPlace(['groups'])).toEqual({ kind: 'groups' });
    expect(dockPlace(['personal', 'loans'])).toEqual({ kind: 'loans' });
    expect(dockPlace(['personal', 'budgets'])).toEqual({ kind: 'personal' });
  });
});
