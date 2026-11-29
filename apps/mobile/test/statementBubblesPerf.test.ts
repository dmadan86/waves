/** billDue scans every entry; it must run once per data change inside useMemo, never per row per render. */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const SRC = readFileSync(
  join(process.cwd(), 'src/components/company/CompanyStatementView.tsx'),
  'utf8',
);

describe('CompanyStatementView perf', () => {
  it('computes billDue only inside the memoised bubbles', () => {
    expect(SRC.match(/billDue\(/g)).toHaveLength(1);
    expect(SRC).toMatch(/const bubbles = useMemo\(/);
  });
});
