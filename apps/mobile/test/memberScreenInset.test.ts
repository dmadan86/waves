import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = readFileSync(join(__dirname, '../src/app/group/[id]/member/[memberId].tsx'), 'utf8');

describe('member page top inset', () => {
  it('pads the status bar once: HeaderBar takes the inset, so Screen drops its top edge', () => {
    // The screen draws PlainHeader, whose HeaderBar adds insets.top itself ...
    expect(source).toContain('<PlainHeader');
    // ... so the Screen that holds it must not add a second top inset.
    const beforeHeader = source.slice(0, source.indexOf('<PlainHeader'));
    const screen = beforeHeader.slice(beforeHeader.lastIndexOf('<Screen'));
    expect(screen).toMatch(/^<Screen edges=\{\[\]\}>/);
  });
});
