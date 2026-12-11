import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { PERSONAL_MENU } from '../src/lib/personalMenu';

// GUARD: a redesign once cut this menu to 3 rows and hid vehicles/licence. Never drop a row.
describe('Personal ⋮ menu', () => {
  it('keeps every option, grouped', () => {
    expect(PERSONAL_MENU.map((m) => `${m.section}:${m.key}`)).toEqual([
      'own:vehicles',
      'own:kids',
      'own:rentals',
      'own:investments',
      'plan:budgets',
      'plan:loans',
      'plan:calendar',
      'plan:bigBills',
      'tools:statement',
      'tools:moneyManager',
      'tools:categories',
      'tools:dates',
      'settings:settings',
    ]);
  });

  it('the header renders from that list and wires every key', () => {
    const src = readFileSync(
      join(__dirname, '../src/components/personal/PersonalTabHeader.tsx'),
      'utf8',
    );
    expect(src).toContain('PERSONAL_MENU.map');
    for (const { key } of PERSONAL_MENU) expect(src).toMatch(new RegExp(`\\b${key}: \\{`));
  });
});
