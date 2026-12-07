import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

/** The iOS wheel only closes through the shared block, so no form may carry its own. */
describe('date picker block', () => {
  for (const file of [
    'src/app/personal/entry.tsx',
    'src/app/personal/loans.tsx',
    'src/app/personal/source/[id].tsx',
  ]) {
    it(`${file} uses the shared DatePickerBlock`, () => {
      const src = readFileSync(file, 'utf8');
      expect(src).toContain('<DatePickerBlock');
      expect(src).not.toContain('<DateTimePicker');
    });
  }
  it('closes on Android by itself and offers Done on iOS', () => {
    const src = readFileSync('src/components/personal/DatePickerBlock.tsx', 'utf8');
    expect(src).toContain("Platform.OS !== 'ios'");
    expect(src).toContain('t.common.done');
  });
});
