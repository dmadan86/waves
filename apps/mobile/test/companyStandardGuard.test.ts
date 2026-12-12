/**
 * Company screens use the standard components (docs/design-standard.md, Rules), like every other
 * screen: SegmentedPills for choosing one of a few, ListCard + ListItem for rows, radius tokens.
 * Scans the company routes and components/company so a company screen cannot drift again. Files in
 * LEGACY predate the rule; each must still offend (a migrated file leaves the list).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

const SRC = join(process.cwd(), 'src');
const walk = (d: string): string[] =>
  readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p) : /\.tsx$/.test(n) ? [p] : [];
  });
const files = [
  ...walk(join(SRC, 'components/company')),
  ...walk(join(SRC, 'app/group/[id]')).filter((p) => /company-/.test(relative(SRC, p))),
]
  // The overview hero and its cards are being rebuilt by the hero PR; cover them once it lands.
  .filter((p) => !relative(SRC, p).startsWith('components/company/dashboard/'))
  .map((p) => [relative(SRC, p), readFileSync(p, 'utf8')] as const);

const RULES: Record<string, { test: (text: string) => boolean; legacy: Record<string, string> }> = {
  'hand-drawn tab pills (use SegmentedPills)': {
    test: (text) => /accessibilityRole="tab"/.test(text),
    legacy: {},
  },
  'raw 12/16 corner radius (use theme.radius)': {
    test: (text) => /borderRadius:\s*(12|16)\b/.test(text),
    legacy: {},
  },
  'per-row cards (use ListCard + ListItem)': {
    test: (text) => /\.map\(\s*\(?[\w{}, ]*\)?\s*=>[\s\S]{0,400}?<(StandardCard|Card)\b/.test(text),
    legacy: {
      'app/group/[id]/company-vendor-order.tsx': 'an editable order form, not a list',
      'components/company/CompanySettingsTop.tsx': 'a grid of stat tiles, not a list',
      'components/company/work/TaskStatTiles.tsx': 'a grid of stat tiles, not a list',
      'components/company/CompanyStatementView.tsx': 'report columns, not a list',
      'components/company/tickets/TicketForm.tsx': 'client picker inside a sheet',
    },
  },
  'hand-drawn row dividers (use ListCard + ListItem)': {
    test: (text) =>
      /border(Top|Bottom)Width:\s*(first|last|isLast|isFirst|index|i|!first|!last|divider)\b/.test(
        text,
      ),
    legacy: {
      'components/company/clients/ClientsList.tsx': 'legend rows of the tally card, not a list',
      'components/company/CompanyCalendarSheets.tsx': 'checkbox picker inside an editor sheet',
      'components/company/details/CompanyDetailsSections.tsx': 'label/value field rows of a form',
      'components/company/employee/EmployeeTabs.tsx': 'label/value field rows of a form',
      'components/company/work/AttendanceRow.tsx': 'attendance row with inline status controls',
    },
  },
};

describe('company screens use the standard components', () => {
  for (const [name, rule] of Object.entries(RULES)) {
    it(`no ${name}`, () => {
      const offenders = files
        .filter(([path, text]) => rule.test(text) && !(path in rule.legacy))
        .map(([path]) => path);
      expect(offenders).toEqual([]);
    });
    it(`every legacy entry for ${name} still offends`, () => {
      const stale = Object.keys(rule.legacy).filter((path) => {
        const found = files.find(([file]) => file === path);
        return !found || !rule.test(found[1]);
      });
      expect(stale).toEqual([]);
    });
  }
});
