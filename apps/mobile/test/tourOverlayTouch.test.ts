import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

// The first-run tour overlay is a full-screen absolute View mounted over the whole
// app. If its container captured touches itself, a stalled fade-in (opacity stuck
// at 0 on iOS) would leave an invisible layer that freezes Home with no way out.
// The container must be box-none so only its visible children take touches.
const source = () =>
  readFileSync(
    fileURLToPath(new URL('../src/components/TourOverlay.tsx', import.meta.url)),
    'utf8',
  );

describe('tour overlay touch passthrough', () => {
  it('the overlay container is box-none so an invisible tour never traps touches', () => {
    const src = source();
    const ret = src.indexOf('return (');
    expect(ret).toBeGreaterThanOrEqual(0);
    const firstView = src.indexOf('<View', ret);
    expect(firstView).toBeGreaterThanOrEqual(0);
    const openingTag = src.slice(firstView, src.indexOf('>', firstView));
    expect(openingTag).toContain('pointerEvents="box-none"');
  });
});
