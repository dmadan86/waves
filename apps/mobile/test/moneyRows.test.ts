import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { Language, plural, STRINGS_BY_LANGUAGE } from '../src/i18n';
import { dueCaption } from '../src/lib/dueCaption';

const read = (p: string) => readFileSync(join(__dirname, '../src', p), 'utf8');

describe('dueCaption', () => {
  const s = STRINGS_BY_LANGUAGE[Language.En].moneyRows;
  it('says due today, due in N days and N days late', () => {
    expect(dueCaption('en', 0, s)).toBe('Due today');
    expect(dueCaption('en', 1, s)).toBe('Due in 1 day');
    expect(dueCaption('en', 3, s)).toBe('Due in 3 days');
    expect(dueCaption('en', -2, s)).toBe('2 days late');
  });
});

describe('one money row', () => {
  it('Transactions, Recurring, Upcoming and Coming up draw TxnRow', () => {
    for (const f of [
      'app/personal/transactions.tsx',
      'app/personal/recurring.tsx',
      'app/personal/upcoming.tsx',
      'components/calm/ComingUpList.tsx',
    ]) {
      expect(read(f), f).toContain('<TxnRow');
    }
  });
  it("the icon rule: the entry's own words go to the badge", () => {
    expect(read('components/personal/TxnRow.tsx')).toContain('description={note ?? undefined}');
    expect(read('app/personal/budgets.tsx')).toContain('description={labelFor(budget.category)}');
  });
  it('no hex in the Personal ledger rows: inks come from theme tokens', () => {
    expect(read('app/personal/transactions.tsx')).not.toMatch(/#16935B|#C8283E/);
    expect(read('components/personal/TxnRow.tsx')).not.toMatch(/#[0-9A-Fa-f]{6}/);
    expect(read('app/personal/recurring.tsx')).not.toMatch(/#[0-9A-Fa-f]{6}/);
  });
  it('Recurring has one segmented control (the Plan tabs), not a second Expense | Income pair', () => {
    expect(read('app/personal/recurring.tsx')).not.toContain('KindPills');
  });
});

describe('upcoming section count pill', () => {
  it('has a count string in every language and pluralises in English', () => {
    for (const lang of [Language.En, Language.Hi, Language.Ta, Language.Ar]) {
      expect(STRINGS_BY_LANGUAGE[lang].personalHome.itemsCount.other).toContain('{n}');
    }
    const f = STRINGS_BY_LANGUAGE[Language.En].personalHome.itemsCount;
    expect(plural('en', 1, f)).toBe('1 item');
    expect(plural('en', 5, f)).toBe('5 items');
  });
});
