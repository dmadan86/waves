/** "Add a site" once opened a sheet nobody drew, so the button did nothing. */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('draws the add-site sheet its buttons open', () => {
  const source = readFileSync('src/components/company/bar/CompanyBudgets.tsx', 'utf8');
  expect(source).toContain('onPress={addSite.open}');
  expect(source).toContain('{addSite.sheet}');
});
