/**
 * Worst-case data (60-char names, 99,99,99,999.99, 500 members) must not push
 * an amount off-screen. These shared pieces carry the fix once; keep it there.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');

describe('worst-case text guard', () => {
  it('MoneyText stays on one line and shrinks to fit', () => {
    const src = read('../../packages/ui/src/components/MoneyText.tsx');
    expect(src).toContain('numberOfLines={1}');
    expect(src).toContain('adjustsFontSizeToFit');
  });

  it('Badge text is one line', () => {
    expect(read('../../packages/ui/src/components/Chip.tsx')).toMatch(
      /<Text variant="micro" numberOfLines=\{1\}/,
    );
  });

  it('ListItem and GroupCard cap the amount column so the title keeps room', () => {
    expect(read('src/components/standard/ListItem.tsx')).toContain("maxWidth: '50%'");
    expect(read('src/components/GroupCard.tsx')).toContain("maxWidth: '45%'");
  });
});
