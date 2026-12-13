/**
 * Guard for the calm Loans list (behind the `calm_screens` tester flag): the old list stays as
 * it was, and the calm one reuses the screen's data, writes, menu and payoff planner.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(join(__dirname, p), 'utf8');
const loans = read('../src/app/personal/loans.tsx');
const calm = read('../src/components/calmScreens/LoansCalm.tsx');

describe('Loans, calm', () => {
  it('is picked by the one hook and falls back to the old list when it is off', () => {
    expect(loans).toMatch(/const calm = useCalmScreens\(\)/);
    expect(loans).toMatch(/\) : calm \? \(\s*<LoansCalm/);
    // The old summary card and loan cards are still the else branch.
    expect(loans).toMatch(/\) : \(\s*<>\s*<SummaryCard/);
    expect(loans).toMatch(/<PayoffPlanner loans=\{loans\}/);
  });
  it('keeps the screen header, sheets and writes; the calm body only draws the list', () => {
    expect(loans).toMatch(/<PlanningScreen/);
    expect(loans).toMatch(/onOpen=\{setEditing\}/);
    expect(loans).toMatch(/calm \? calmLoanItems\(menuLoan\) : \[\]/);
    expect(loans).toMatch(/label: t\.personal\.recordPayment/);
    expect(calm).not.toMatch(/Upsert|supabase|backend/);
  });
  it('draws the title, figure, chips, ringed rows and the planner card from the kit', () => {
    const order = [
      'k.loansTitle',
      'k.leftToRepay',
      '<CapsuleChip',
      '<Ring',
      'k.extraTitle',
      '<PayoffPlanner',
    ];
    const at = order.map((key) => calm.indexOf(key));
    expect(at.every((i) => i > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(calm).toMatch(/from '\.\/CalmKit'/);
  });
  it('has its strings in all four languages', () => {
    const strings = read('../src/i18n/calmScreens.ts');
    expect(strings.match(/^ {2}loansTitle:/gm)).toHaveLength(5); // the interface and the four languages;
  });
});
