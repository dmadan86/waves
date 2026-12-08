import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('Home My money + Family tiles', () => {
  it('no separate Family or Cash tile: family rows lead Groups; savings/investments are quiet links', () => {
    const src = readFileSync(join(__dirname, '../src/components/home/HomeSpaces.tsx'), 'utf8');
    expect(src).not.toContain('<FamilyTile');
    expect(src).not.toContain('<MoneyTile');
    expect(src).toContain('<MoneyLink');
    expect(src).not.toMatch(/title:\s*h\.family,\s*rows:\s*family/);
  });
});
