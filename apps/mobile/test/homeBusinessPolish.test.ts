import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { i18nSource } from './support/i18nSource';

const read = (p: string): string => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const count = (s: string, needle: string): number => s.split(needle).length - 1;

describe('Home and Business polish guards', () => {
  it('Family section rows drop the type chip; mixed lists keep it', () => {
    expect(read('src/app/(tabs)/groups.tsx')).toContain('hideTypeTag={row.inFamily}');
    expect(read('src/app/(tabs)/groups.tsx')).toContain(
      'section(t.homeToday.family, family, true)',
    );
    const row = read('src/components/home/GroupRow.tsx');
    expect(row).toContain('typeTag && !hideTypeTag');
    expect(row).toContain('hideTypeTag = false');
    // Home's mixed Groups list never passes it.
    expect(read('src/components/home/HomeSpaces.tsx')).not.toContain('hideTypeTag={true}');
  });

  it('per-row Remind is a quiet icon button named for the person', () => {
    const src = read('src/components/home/HomeToday.tsx');
    expect(src).toContain('<IconButton');
    expect(src).toContain('fill(h.remindName, { name: title })');
    const i18n = i18nSource();
    // One type line + en, ta, hi, ar.
    expect(count(i18n, '    remindName: ')).toBe(5);
  });

  it('the tab-bar clearance clears the raised mic and its rim, plus a breath', () => {
    const src = read('../../packages/ui/src/components/PillTabBar.tsx');
    const body = src.slice(src.indexOf('export function useTabBarClearance'));
    expect(body.slice(0, 700)).toMatch(/CENTER_RAISE\s*\+\s*CENTER_RIM\s*\+\s*spacing\.lg/);
  });

  it('Business terms (advance, bata, pending) have an info icon with an explainer in every language', () => {
    expect(read('src/components/company/bar/CompanyPending.tsx')).toContain('termPendingBody');
    expect(read('src/components/company/dashboard/EmployeeHome.tsx')).toContain('termAdvanceBody');
    const entry = read('src/app/group/[id]/company-entry.tsx');
    expect(entry).toContain('termAdvanceBody');
    expect(entry).toContain('termBataBody');
    const i18n = i18nSource();
    for (const key of ['termAdvanceBody', 'termBataBody', 'termPendingBody']) {
      expect(count(i18n, `\n    ${key}:`), key).toBe(5);
    }
  });
});
