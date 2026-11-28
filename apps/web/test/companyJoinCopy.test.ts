import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('web invite page for a company', () => {
  const src = readFileSync(join(__dirname, '..', 'src', 'components', 'JoinFlow.tsx'), 'utf8');
  it('uses company wording instead of splitting costs', () => {
    expect(src).toContain('t.join.companyLine');
    expect(src).toContain('t.join.companyWhy');
    expect(src).not.toMatch(
      /<p>\{plural\(locale, preview\.memberCount, t\.join\.splittingHere\)\}<\/p>/,
    );
  });
});
