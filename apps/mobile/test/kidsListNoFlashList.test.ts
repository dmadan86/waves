/**
 * Sentry WAVES-2N: saving a child crashed Android on /kids with Fabric's "addViewAt: failed to
 * insert view ... The specified child already has a parent". The list swapped from the empty
 * state to a recycling FlashList in one commit. A family has a few children, so the list is a
 * plain ScrollView; keep it that way.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('Kids list', () => {
  const src = readFileSync(join(__dirname, '../src/app/kids/index.tsx'), 'utf8');
  it('is not a recycling FlashList', () => {
    expect(src).not.toContain('<FlashList');
    expect(src).toContain('<ScrollView');
  });
});
