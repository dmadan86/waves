import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(join(__dirname, '..', 'src', 'app', 'join.tsx'), 'utf8');

describe('join page for a company', () => {
  it('uses company wording and art', () => {
    for (const key of [
      'joinCompanyLine',
      'joinCompany',
      'joinCompanyAddTitle',
      'joinCompanyTeamTitle',
    ])
      expect(src).toContain(`t.misc.${key}`);
    expect(src).toContain('company/hero-building.webp');
  });
  it('lands on the company home, not Add entry', () => {
    expect(src).not.toContain('company-entry?intro');
  });
});
