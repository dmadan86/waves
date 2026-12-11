import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  householdBudgetNudge,
  householdNeeds,
  soleCounterparty,
  spendByDateRows,
} from '@/lib/householdToday';

const bill = (key: string, inDays: number) => ({
  key,
  kind: 'bill' as const,
  title: key,
  date: '2026-11-28',
  inDays,
  amount: 100n,
  currency: 'INR',
  ruleId: key,
});

describe('spendByDateRows', () => {
  it('sums per date inside the window, in one currency', () => {
    const rows = [
      { date: '2026-11-23', amount: 100n, currency: 'INR' },
      { date: '2026-11-23', amount: 50n, currency: 'INR' },
      { date: '2026-11-24', amount: 70n, currency: 'USD' },
      { date: '2026-11-30', amount: 9n, currency: 'INR' },
    ];
    expect(spendByDateRows(rows, 'INR', '2026-11-22', '2026-11-28')).toEqual({
      '2026-11-23': 150n,
    });
  });
});

describe('householdNeeds', () => {
  it('takes bills due today or overdue, overdue first, and a settle item when not settled', () => {
    const out = householdNeeds({
      upcoming: [bill('b', 0), bill('later', 3), bill('a', -2)],
      settled: false,
    });
    expect(out.map((n) => n.kind)).toEqual(['bill', 'bill', 'settle']);
    expect(out[0]).toMatchObject({ key: 'a' });
  });
  it('has no settle item when settled', () => {
    expect(householdNeeds({ upcoming: [], settled: true })).toEqual([]);
  });
});

describe('householdBudgetNudge', () => {
  it('is quiet with no budget or under 90 percent', () => {
    expect(householdBudgetNudge(null, 100n, '2026-11-10')).toBeNull();
    expect(householdBudgetNudge(1000n, 899n, '2026-11-10')).toBeNull();
  });
  it('reports percent, what is left and days left from 90 percent', () => {
    expect(householdBudgetNudge(1000n, 950n, '2026-11-10')).toEqual({
      percent: 95,
      remaining: 50n,
      daysLeft: 20,
    });
    expect(householdBudgetNudge(1000n, 1500n, '2026-11-10')?.remaining).toBe(-500n);
  });
});

describe('Family Home shares the Today pieces', () => {
  const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  it('household uses the Personal layout: Personal header bar and Personal Home, no scenic hero', () => {
    const hh = read('src/components/household/HouseholdScreen.tsx');
    // Personal's own Home, fed by the group; Personal's own header bar around it.
    for (const piece of [
      'useHouseholdDashboardHeader(',
      '<PersonalToday',
      'scope={scope}',
      '<NeedsYouCard',
    ])
      expect(hh).toContain(piece);
    for (const gone of ['GroupHero', 'GroupSlimBar', 'ScenicScreen', '<TodayWeek', '<ComingUpHome'])
      expect(hh).not.toContain(gone);
    expect(hh).not.toContain('<TabHeader');
    expect(hh).not.toContain('<CalmHeader');
    // Share it pots have no debt: no Settle up in the menu.
    expect(read('src/components/household/HouseholdTabHeader.tsx')).toContain(
      'isPoolGroup(group.data)\n      ? []',
    );
    const header = read('src/components/household/HouseholdTabHeader.tsx');
    expect(header).toContain('<TabHeaderBar');
    expect(read('src/components/personal/PersonalTabHeader.tsx')).toContain('<TabHeaderBar');
    const today = read('src/components/personal/PersonalToday.tsx');
    expect(today).toContain('<PeriodSwitch');
    expect(today).toContain('<ComingUpList');
    expect(today).toContain('scope?: PeriodScope');
    // Every household bar tab wears its Home's dashboard (owner, 2026-12-12); the views opened
    // from a tab (Members, bills, income, upcoming) keep the plain header bar.
    expect(read('src/app/group/[id]/index.tsx')).toContain('<HouseholdTabScreen');
    expect(read('src/app/group/[id]/insights.tsx')).toContain('<HouseholdTabScreen');
    expect(read('src/app/group/[id]/money.tsx')).toContain('<HouseholdTabScreen');
    expect(hh).toContain('<HouseholdTabScreen');
    expect(read('src/app/group/[id]/members.tsx')).toContain('<HouseholdTabHeader');
    expect(read('src/components/ScenicScope.tsx')).toContain('hasHouseholdHome(group.data)');
    // Personal's Recap and rent card are reused for a household, not copied.
    expect(read('src/app/personal/recap.tsx')).toContain('useHouseholdLedger(params.space)');
    expect(hh).toContain('<RentNeedRow');
    expect(hh).toContain('<UncategorizedNeedRow');
    expect(hh).toContain('<PrivacyPill');
    expect(hh).toContain('paidTxns');
    // The fifth tab is Money, as on Personal; Members opens from the header menu.
    expect(read('src/components/AppTabBar.tsx')).toContain("key: 'money'");
    expect(read('src/app/group/[id]/money.tsx')).toContain('<AccountsBody');
    expect(read('src/app/captures/statement.tsx')).toContain('useHouseholdLedger(space)');
    expect(read('src/app/investments/index.tsx')).toContain('usePersonalWealth(space)');
  });
});

describe('soleCounterparty', () => {
  const tr = (from: string, to: string, currency = 'INR') => ({ from, to, currency });
  it('names the one person the viewer owes or is owed by', () => {
    expect(soleCounterparty([tr('me', 'p')], 'me', 'INR')).toBe('p');
    expect(soleCounterparty([tr('p', 'me')], 'me', 'INR')).toBe('p');
  });
  it('is null for several people, none, other currencies or no viewer', () => {
    expect(soleCounterparty([tr('me', 'a'), tr('b', 'me')], 'me', 'INR')).toBeNull();
    expect(soleCounterparty([tr('a', 'b')], 'me', 'INR')).toBeNull();
    expect(soleCounterparty([tr('me', 'a', 'USD')], 'me', 'INR')).toBeNull();
    expect(soleCounterparty([tr('me', 'a')], null, 'INR')).toBeNull();
  });
});
