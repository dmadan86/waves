import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { plainAmount } from '../src/lib/homeToday';

const read = (p: string): string => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');

describe('Home money precision', () => {
  it('keeps real minor units and drops only a bare .00', () => {
    expect(plainAmount(152472n, 'INR', 'en-IN')).toBe('₹1,524.72');
    expect(plainAmount(187200n, 'INR', 'en-IN')).toBe('₹1,872');
    expect(plainAmount(3358250n, 'INR', 'en-IN')).toBe('₹33,582.50');
  });

  it('no Home card rounds a balance or summary total to whole units', () => {
    for (const f of [
      'components/home/HomeSpendingCard.tsx',
      'components/home/CollectPayTiles.tsx',
      'components/home/BalanceSide.tsx',
      'components/home/HomeSpaces.tsx',
    ]) {
      const src = read(f);
      expect(src, f).not.toMatch(/whole:\s*true/);
      expect(src, f).not.toContain('wholeAmount(');
    }
  });
});
