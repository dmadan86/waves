import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Owner: one hero everywhere (the Home look). No duplicate headline total beside the two-column
// stats, a standard divider between stats and actions, one icon size, no solid-blue hero card.
const read = (p: string): string => readFileSync(join(__dirname, '../src', p), 'utf8');

describe('one hero style', () => {
  it('Groups hero hides the headline total and uses the Home two-column stats', () => {
    const src = read('app/(tabs)/groups.tsx');
    expect(src).toMatch(/<HomeBalanceCard[\s\S]*?\bhideFigure\b[\s\S]*?<CollectPayTiles/);
    expect(src).not.toContain('owedChips');
  });

  it('a hero that carries a headline total keeps it only beside different figures', () => {
    // Family and Company headlines (spent this month, payments due) are not the stats' sum.
    expect(read('components/household/HouseholdScreen.tsx')).toMatch(/amountText=/);
    expect(read('components/company/dashboard/CompanyHero.tsx')).toMatch(/amountText=/);
  });

  it('stats and actions are separated by the standard divider', () => {
    expect(read('components/dashboard/DashboardActions.tsx')).toMatch(
      /borderTopWidth: 1,\s*borderTopColor: theme\.color\.border/,
    );
    expect(read('components/home/QuickActionsRow.tsx')).toMatch(
      /borderTopWidth: tile \? 0 : 1,\s*borderTopColor: theme\.color\.border/,
    );
  });

  it('icon sizes come from the one token file', () => {
    for (const f of [
      'components/dashboard/DashboardActions.tsx',
      'components/dashboard/DashboardStats.tsx',
      'components/home/BalanceSide.tsx',
      'components/home/HomeQuickActions.tsx',
      'components/standard/SummaryCard.tsx',
    ]) {
      expect(read(f), f).toContain('dashboard/heroSizes');
    }
    expect(read('components/dashboard/DashboardStats.tsx')).not.toMatch(/size=\{stacked/);
    expect(read('components/home/HomeQuickActions.tsx')).not.toMatch(/size=\{2[0-9]\}/);
    expect(read('app/(tabs)/friends.tsx')).not.toMatch(/Ionicons name="[a-z-]+" size=\{2\d\}/);
  });

  it('no solid-blue hero card: SummaryCard is the surface hero look', () => {
    const src = read('components/standard/SummaryCard.tsx');
    expect(src).not.toMatch(/LinearGradient|#0A66C2|#0A4FA8|fixedWhite/);
    expect(src).toContain('StandardCard');
  });

  it('company home sections use the one section gap', () => {
    for (const f of [
      'components/company/dashboard/CompanyDashboardScreen.tsx',
      'components/company/dashboard/OverviewGrid.tsx',
      'components/company/dashboard/OverviewTaskBoard.tsx',
      'components/company/dashboard/OwnerDashboard.tsx',
    ]) {
      expect(read(f), f).toContain('SECTION_GAP');
    }
    expect(read('components/company/dashboard/OwnerDashboard.tsx')).not.toMatch(/gap: 12/);
  });
});
