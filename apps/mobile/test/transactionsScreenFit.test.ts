import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { i18nSource } from './support/i18nSource';

// From the owner's screen recording: pushed from Home's "Categorize", the title and
// type chips truncated, the Uncategorized view could not categorize, and the empty
// state repeated the header subtitle.
const read = (p: string) => readFileSync(join(__dirname, p), 'utf8');
const src = read('../src/app/personal/transactions.tsx');
const i18n = i18nSource();

describe('personal transactions screen', () => {
  it('shows the standard back button only when pushed, with the actions at the far end', () => {
    // Pushed (a drill-in): the plain back header with the actions. The tab root: the dashboard.
    expect(src).toMatch(/if \(drillIn\)/);
    expect(src).toMatch(/<PlainHeader/);
    expect(src).toMatch(/<PersonalTabScreen/);
    expect(src).toMatch(/const actions/);
  });
  it('keeps the type chip labels whole: the chips scroll sideways, the filter is icon-only', () => {
    expect(src).toMatch(/<ScrollView\s+horizontal/);
    expect(src).not.toMatch(/\{t\.personal\.filterLabel\}\s*<\/Text>/);
  });
  it('opens the category picker from a row in the Uncategorized view', () => {
    expect(src).toMatch(/uncategorizedOnly[\s\S]{0,200}setCategorizing/);
    expect(src).toMatch(/useUpsertPersonalRecord/);
    expect(src).toMatch(/visible=\{categorizing !== null\}/);
  });
  it('empty state has its own line per locale and no plus icon on Clear filters', () => {
    expect(src).not.toMatch(/body=\{t\.personal\.transactionsSubtitle\}/);
    expect(src).toMatch(/t\.personal\.noEntriesForFilter/);
    expect(src).not.toMatch(/actionIcon/); // PersonalEmpty has no plus icon at all
    expect(i18n.match(/noEntriesForFilter:/g)?.length).toBe(5); // type + en, ta, hi, ar
  });
});
