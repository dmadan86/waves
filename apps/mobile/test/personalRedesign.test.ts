import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { isPersonalMode, personalActiveKey } from '../src/lib/tabBar';

const read = (p: string) => readFileSync(join(__dirname, '../src', p), 'utf8');

describe('Personal redesign: header and menu', () => {
  const header = read('components/personal/PersonalTabHeader.tsx');
  it('every Personal tab root wears the one header with the space pill', () => {
    expect(header).toContain('<SpacePill current="personal"');
    for (const f of [
      'app/(tabs)/me.tsx',
      'app/personal/transactions.tsx',
      'app/personal/spending.tsx',
      'app/personal/accounts.tsx',
      'components/PlanningTabs.tsx',
    ]) {
      expect(read(f), f).toContain('<PersonalTabHeader');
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
  it('the ⋮ menu has only Reminders, Import a statement and Settings', () => {
    expect(header).toContain("route: '/dates'");
    expect(header).toContain("route: '/captures/statement'");
    expect(header).toContain("route: '/profile?space=personal'");
    expect(header.match(/section: '/g)).toHaveLength(3);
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
    expect(money).toContain("openPlanning('budgets')");
    expect(money).toContain("openPlanning('loans')");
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
    expect(actions).toContain("personal ? 'personal' : 'all'");
    expect(actions).toContain('personal ? a.open');
  });
});

describe('Personal redesign: strings', () => {
  const i18n = read('i18n/index.ts');
  it('has the period and menu sections in all four languages', () => {
    expect(i18n.match(/^ {2}period: \{/gm)).toHaveLength(5);
    expect(i18n.match(/^ {2}personalMenu: \{/gm)).toHaveLength(5);
  });
});
