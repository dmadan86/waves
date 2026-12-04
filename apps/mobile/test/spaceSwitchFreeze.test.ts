import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

// Personal -> switcher -> "With people" froze the whole app on iOS: the switch navigated
// (dismissTo '/') in the same tick it closed the sheet, tearing down the screen that owned the
// still-presented Modal. iOS left that orphaned, invisible modal on top, eating every tap.
// The rule now: the sheet reports when it has fully closed, and only then do we navigate.
const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

describe('space switch never navigates under a closing modal', () => {
  it('every navigation in the space switcher waits for the sheet to close', () => {
    const src = read('../src/components/SpaceSwitcher.tsx');
    const start = src.indexOf('export function SpaceSwitchSheet(');
    const end = src.indexOf('\nexport ', start + 1);
    const body = src.slice(start, end);
    const navLines = body.split('\n').filter((l) => /\brouter(\.|\[)/.test(l));
    expect(navLines.length).toBeGreaterThan(0);
    for (const line of navLines) expect(line).toContain('closeThen(');
    expect(body).toContain('onClosed={');
  });

  it('the sheet fires onClosed only after its Modal has been unmounted', () => {
    const src = read('../src/components/standard/TopSwitcherSheet.tsx');
    const unmount = src.indexOf('setMounted(false);');
    const fire = src.indexOf('closedRef.current?.()');
    expect(unmount).toBeGreaterThan(0);
    expect(fire).toBeGreaterThan(unmount);
  });
});
