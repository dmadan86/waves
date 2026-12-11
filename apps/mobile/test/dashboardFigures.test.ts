import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { PersonalTxn } from '@waves/core';

import { dueSummary, personalHeroFigures } from '../src/lib/dashboardFigures';
import type { UpcomingRow } from '../src/lib/personalUpcoming';

const txn = (id: string, date: string, amount: bigint, o: Partial<PersonalTxn> = {}): PersonalTxn =>
  ({
    id,
    kind: 'expense',
    amount,
    currency: 'INR',
    category: 'food',
    note: null,
    date,
    loanId: null,
    recurringId: null,
    ...o,
  }) as PersonalTxn;

const txns: PersonalTxn[] = [
  txn('a', '2026-11-29', 100n),
  txn('b', '2026-11-28', 300n, { category: 'travel' }),
  txn('c', '2026-11-20', 50n),
  txn('d', '2026-10-15', 200n),
  txn('i', '2026-11-01', 1000n, { kind: 'income', category: 'inc.salary' }),
  txn('usd', '2026-11-29', 999n, { currency: 'USD' }),
];

describe('personal dashboard hero', () => {
  it('is this month: spent, income and what is left, in one currency', () => {
    const f = personalHeroFigures({
      txns,
      budgets: [],
      currency: 'INR',
      today: '2026-11-29',
      weekStart: 1,
    });
    expect(f).toEqual({ spent: 450n, income: 1000n, net: 550n });
  });

  it('makes no claim about what is left without income', () => {
    const f = personalHeroFigures({
      txns,
      budgets: [],
      currency: 'INR',
      today: '2026-10-20',
      weekStart: 1,
    });
    expect(f).toEqual({ spent: 200n, income: 0n, net: null });
  });
});

const row = (o: Partial<UpcomingRow>): UpcomingRow => ({
  key: String(Math.random()),
  kind: 'bill',
  tone: 'brand',
  inDays: 2,
  date: '2026-12-12',
  amount: 100n,
  currency: 'INR',
  ...o,
});

describe('due this week', () => {
  it('sums the bills within the week, late ones included', () => {
    const d = dueSummary(
      [row({ amount: 100n }), row({ amount: 250n, inDays: -3 }), row({ amount: 40n, inDays: 7 })],
      'INR',
    );
    expect(d).toEqual({ count: 3, total: 390n, overdue: true });
  });

  it('leaves out income, dates, other currencies and anything past the week', () => {
    const d = dueSummary(
      [
        row({ income: true }),
        row({ kind: 'date', amount: undefined }),
        row({ currency: 'USD' }),
        row({ inDays: 8 }),
        row({ amount: undefined }),
      ],
      'INR',
    );
    expect(d).toEqual({ count: 0, total: 0n, overdue: false });
  });

  it('counts an expected bill whose day has passed as late', () => {
    expect(dueSummary([row({ inDays: 0, overdue: true })], 'INR').overdue).toBe(true);
  });

  it("reads a household's bills the same way", () => {
    const bill = { key: 'b', kind: 'bill' as const, title: 'Rent', date: '2026-12-12' };
    const d = dueSummary(
      [
        { ...bill, inDays: 2, amount: 900n, currency: 'INR' },
        { ...bill, inDays: 12, amount: 50n, currency: 'INR' },
      ],
      'INR',
    );
    expect(d).toEqual({ count: 1, total: 900n, overdue: false });
  });
});

describe('one dashboard for every front screen', () => {
  const read = (p: string) => readFileSync(join(__dirname, '..', 'src', p), 'utf8');

  it('all three front screens draw the shared shell, hero card and action row', () => {
    for (const f of [
      'app/(tabs)/index.tsx',
      'app/(tabs)/me.tsx',
      'components/company/dashboard/CompanyDashboardScreen.tsx',
      'components/household/HouseholdScreen.tsx',
    ]) {
      expect(read(f), f).toMatch(/<DashboardScreen/);
      // Personal's and a household's Home build their row with the hook their bar tabs share.
      const row =
        f === 'app/(tabs)/me.tsx'
          ? /usePersonalDashboardHeader\(/
          : f === 'components/household/HouseholdScreen.tsx'
            ? /useHouseholdDashboardHeader\(/
            : /<DashboardHeader/;
      expect(read(f), f).toMatch(row);
    }
    expect(read('components/personal/PersonalTabHeader.tsx')).toMatch(/<DashboardHeader/);
    expect(read('components/household/HouseholdTabScreen.tsx')).toMatch(/<DashboardHeader/);
    for (const f of [
      'app/(tabs)/me.tsx',
      'components/company/dashboard/CompanyHero.tsx',
      'components/company/dashboard/ManagerHome.tsx',
      'components/company/dashboard/EmployeeHome.tsx',
      'components/company/vendors/VendorHome.tsx',
      'components/household/HouseholdScreen.tsx',
    ]) {
      const s = read(f);
      expect(s, f).toMatch(/<HomeBalanceCard/);
      expect(s, f).toMatch(/<DashboardStats/);
      expect(s, f).toMatch(/<DashboardActions/);
    }
    expect(read('components/home/HomeQuickActions.tsx')).toMatch(/<DashboardActions/);
  });

  it('the owner and manager Overviews pass their hero, and Edit layout keeps the plain frame', () => {
    expect(read('components/company/dashboard/OwnerDashboard.tsx')).toMatch(/hero=\{/);
    expect(read('components/company/dashboard/ManagerHome.tsx')).toMatch(/hero=\{/);
    expect(read('components/company/bar/SectionShell.tsx')).toContain(
      'if (overview && hero && !editing)',
    );
  });

  it("a household's Home asks Waves about that household; a vendor's home is a company dashboard", () => {
    const hh = read('components/household/HouseholdScreen.tsx');
    expect(hh).toContain('/personal/ask?space=${groupId}');
    expect(hh).toMatch(/useHouseholdDashboardHeader\(/);
    expect(read('components/household/HouseholdTabScreen.tsx')).toMatch(/useHouseholdHeader\(/);
    expect(hh).toMatch(/<PersonalToday[^>]*scope=\{scope\}[^>]*bare/);
    expect(read('components/company/vendors/VendorHome.tsx')).toMatch(/<CompanyDashboardScreen/);
  });

  it('pull to refresh flushes the sync on every dashboard', () => {
    expect(read('components/dashboard/DashboardScreen.tsx')).toMatch(/usePullRefresh\(\)/);
  });
});
