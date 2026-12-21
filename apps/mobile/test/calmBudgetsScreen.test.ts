import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { i18nSource } from './support/i18nSource';

const src = readFileSync(join(__dirname, '../src/app/personal/budgets.tsx'), 'utf8');
const i18n = i18nSource();

describe('calm Budgets screen', () => {
  it('keeps the shared Planning screen and switch', () => {
    // The Plan tab root: the dashboard shell with the Recurring | Budgets | Loans switch on it.
    expect(src).toMatch(/<PlanningScreen\s+value="budgets"/);
  });
  it('shows the month ring card and sorted flat rows', () => {
    expect(src).toMatch(/<Ring/);
    expect(src).toMatch(/t\.planMonth\.overBy/);
    expect(src).toMatch(/sortCategories\(/);
  });
  it('drops the ring, gradient and pill badges', () => {
    expect(src).not.toMatch(/BudgetRing|LinearGradient|borderRadius: theme\.radius\.pill/);
  });
  it('has the new strings in all languages', () => {
    expect(i18n.match(/^ {4}rowOver: /gm)).toHaveLength(5);
  });
});
