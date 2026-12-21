import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { isPersonalMode, personalActiveKey } from '../src/lib/tabBar';
import { i18nSource } from './support/i18nSource';

const read = (p: string) => readFileSync(join(__dirname, '../src', p), 'utf8');

describe('Personal redesign: header and menu', () => {
  const header = read('components/personal/PersonalTabHeader.tsx');
  it('every Personal tab root wears the one header with the space pill', () => {
    expect(header).toContain('<SpacePill current="money"');
    // Every Personal bar tab is the dashboard (owner, 2026-12-12): one header row, built by
    // usePersonalDashboardHeader from the same usePersonalHeader (bell, mic, ⋮ menu).
    expect(read('app/(tabs)/me.tsx')).toContain('usePersonalDashboardHeader(');
    expect(header).toContain('export function usePersonalHeader');
    expect(header).toContain('export function usePersonalDashboardHeader');
    expect(read('components/personal/PersonalTabScreen.tsx')).toContain(
      'usePersonalDashboardHeader(',
    );
    for (const f of [
      'app/personal/transactions.tsx',
      'app/personal/spending.tsx',
      'app/personal/accounts.tsx',
      'components/PlanningTabs.tsx',
    ]) {
      expect(read(f), f).toContain('<PersonalTabScreen');
      expect(read(f), f).not.toContain('<PersonalTabHeader');
    }
  });
  it('puts the bell, then the mic, then the ⋮ on the right, and no date line', () => {
    const at = ['notifications-outline', 'mic-outline', 'ellipsis-vertical'].map((i) =>
      header.indexOf(`icon="${i}"`),
    );
    expect(at.every((i) => i > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(read('app/(tabs)/me.tsx')).not.toContain('dateLine');
  });
  it('the ⋮ menu keeps Reminders, Import a statement and Settings', () => {
    expect(header).toContain("route: '/dates'");
    // Import opens the chooser, and the chooser keeps the statement one tap away.
    expect(header).toContain("route: '/personal/import'");
    expect(read('app/personal/import.tsx')).toContain("route: '/captures/statement'");
    expect(header).toContain("route: '/profile?space=personal'");
    expect(header).toContain('PERSONAL_MENU.map');
  });
  it('the features that lost their menu row stay reachable from the Money tab', () => {
    const money = read('app/personal/accounts.tsx');
    for (const route of [
      '/personal/calendar',
      '/personal/bigbills',
      '/personal/ask',
      '/actions?space=personal',
      '/investments',
      '/vehicles',
      '/rentals',
    ]) {
      expect(money, route).toContain(route);
    }
    // Budgets and Loans are reachable from ONE place: the Plan tab.
    expect(money).not.toContain("openPlanning('budgets')");
    expect(money).not.toContain("openPlanning('loans')");
  });
});

describe('Personal redesign: one Settings, All actions in context', () => {
  it('Settings opened from Personal leads with a Personal section', () => {
    const profile = read('app/profile.tsx');
    expect(profile).toContain("space === 'personal'");
    for (const route of [
      '/personal/setup',
      '/settings/categories',
      '/settings/lock',
      '/settings/scene',
    ]) {
      expect(profile, route).toContain(route);
    }
    expect(profile.indexOf('pm.settingsTitle')).toBeLessThan(
      profile.indexOf('t.account.sectionAccount'),
    );
  });
  it('All actions from Personal keeps the Personal bar and opens on the Personal chip', () => {
    expect(isPersonalMode(['actions'], 'personal')).toBe(true);
    expect(isPersonalMode(['actions'])).toBe(false);
    expect(personalActiveKey(['actions'], 'personal')).toBe('');
    const actions = read('app/actions.tsx');
    expect(actions).toContain("space === 'personal' || space === 'family' ? space : 'all'");
    expect(actions).toContain('title={a.open}');
  });
});

describe('Personal redesign: strings', () => {
  const i18n = i18nSource();
  it('has the period and menu sections in all four languages', () => {
    expect(i18n.match(/^ {2}period: \{/gm)).toHaveLength(5);
    expect(i18n.match(/^ {2}personalMenu: \{/gm)).toHaveLength(5);
  });
});

describe('Personal redesign 3: names, one empty state, insets', () => {
  const i18n = i18nSource();
  it('the tabs are Home / Transactions / Plan / Reports / Money', () => {
    expect(i18n).toContain("navPlanning: 'Plan',");
    expect(i18n).toContain("navAccounts: 'Money',");
    expect(read('components/PlanningTabs.tsx')).toContain('t.personalHome.navPlanning');
  });
  it('Personal screens use PersonalEmpty, never their own empty art or EmptyStateCta', () => {
    for (const f of [
      'app/personal/budgets.tsx',
      'app/personal/loans.tsx',
      'app/personal/recurring.tsx',
      'app/personal/transactions.tsx',
      'app/personal/spending.tsx',
      'app/investments/index.tsx',
      'app/vehicles/index.tsx',
      'app/kids/index.tsx',
      'app/rentals/index.tsx',
    ]) {
      const src = read(f);
      expect(src, f).toContain('<PersonalEmpty');
      expect(src, f).not.toContain('EmptyStateCta');
    }
    expect(read('components/personal/PersonalEmpty.tsx')).not.toMatch(/#[0-9A-Fa-f]{6}/);
  });
  it('an empty Plan screen hides the header +', () => {
    expect(read('app/personal/budgets.tsx')).toContain('budgets.length > 0');
    expect(read('app/personal/recurring.tsx')).toContain('recurrings.length > 0');
  });
  it('Reports and Ask apply the top inset once, and Ask formats its times', () => {
    expect(read('app/personal/spending.tsx')).toContain('<Screen edges={[]}>');
    const ask = read('app/personal/ask.tsx');
    expect(ask).toContain('<Screen edges={[]}>');
    expect(ask).toContain('timeLabel(item.at)');
  });
});

describe('All actions screen', () => {
  const actions = read('app/actions.tsx');
  it('has the standard header, no greeting, no raw hex', () => {
    expect(actions).toContain('<PlainHeader title={a.open} collapse={collapse} />');
    expect(actions).not.toContain('a.title');
    expect(actions).not.toMatch(/#[0-9A-Fa-f]{3,6}\b/);
  });
  // Owner preferred the coloured tiles over list rows (2026-11-29): every section is the tile grid.
  it('every section is the coloured tile grid', () => {
    expect(actions).toContain('<ActionTileButton');
    expect(actions).toContain('<ActionGrid>');
    expect(read('components/standard/ActionGrid.tsx')).toContain('ACTION_COLORS[color]');
    expect(actions).not.toContain('<ListCard>');
  });
  it('every tile outside Quick has a description in all four languages', () => {
    const i18n = i18nSource();
    expect(i18n.match(/^ {2}actionDescs: \{/gm)).toHaveLength(5);
  });
});
