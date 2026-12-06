import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const SCREEN = readFileSync(join(__dirname, '..', 'src/app/(tabs)/captures.tsx'), 'utf8');

describe('Review "File as suggested"', () => {
  it("counts only the open tab's rows", () => {
    expect(SCREEN).toMatch(/const suggestedRows = useMemo\(\s*\(\) => tabRows\.filter/);
  });

  it('keys each batch by its capture ids, so a second batch cannot replace the first', () => {
    expect(SCREEN).toContain("`capture-file-all:${items.map((item) => item.id).join(',')}`");
    expect(SCREEN).not.toContain("'capture-file-all-suggested'");
  });

  it('keeps the confirmation to the Undo toast', () => {
    expect(SCREEN).toContain('quiet: true');
  });
});
