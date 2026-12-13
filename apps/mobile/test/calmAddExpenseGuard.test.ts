/**
 * Guard for the calm Add expense frame (behind the `calm_screens` tester flag): the form is the
 * old screen's own, so every write stays; only the header, the folded rows and the bar change,
 * picked by the one `useCalmScreens` hook, with the old banner and footer left in place.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(join(__dirname, p), 'utf8');
const screen = read('../src/app/group/[id]/add-expense.tsx');
const calm = read('../src/components/calmScreens/AddExpenseCalm.tsx');
const i18n = read('../src/i18n/calmScreens.ts');

describe('Add expense, calm', () => {
  it('is picked by the one hook and falls back to the old banner and footer when off', () => {
    expect(screen).toMatch(/const calm = useCalmScreens\(\)/);
    expect(screen).toMatch(/\{calm \? \(\s*<AddExpenseCalmHeader/);
    expect(screen).toMatch(/\) : \(\s*<ExpenseBanner/);
    expect(screen).toMatch(/\{calm \? \(\s*<AddExpenseMicButton/);
    expect(screen).toMatch(/\) : \(\s*<View style=\{\{ flex: 1, minWidth: 0 \}\}>\s*<MoneyText/);
    expect(screen).toMatch(/marginTop: calm \? 0 : -\(theme\.spacing\.md \+ theme\.spacing\.lg\)/);
  });
  it('keeps the same save, validation and every field', () => {
    expect(screen).toMatch(/onPress=\{\(\) => void submit\(\)\}/);
    expect(screen).toMatch(/disabled=\{!canSave \|\| saving\}/);
    for (const field of [
      '<AmountField',
      '<DescriptionField',
      '<CategoryRow',
      '<LocationField',
      '<CurrencyRate',
    ])
      expect(screen).toContain(field);
  });
  it('folds the extra rows in place, open on edits and deposits: one screen, no route jump', () => {
    expect(screen).toMatch(/moreOpen \|\| Boolean\(editing\) \|\| isDeposit/);
    expect(screen).toMatch(/\{calm && !moreShown \? null : \(/);
    expect(calm).not.toMatch(/router\.push\(.*add-expense/);
  });
  it('the mic opens the existing voice route for this group; controls stay compact', () => {
    expect(calm).toMatch(/pathname: '\/voice', params: \{ group: groupId \}/);
    expect(calm).not.toMatch(/height: 4[0-9]/);
    expect(i18n.match(/sayItInstead:/g)).toHaveLength(5);
  });
});
