import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(__dirname, '../src');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return path.endsWith('.tsx') ? [path] : [];
  });
}

/**
 * Every menu drops from the control that was pressed, measured when it was pressed. Without
 * `anchor` it falls back to the header's top right corner: hundreds of pixels from a row, and
 * nowhere near a header ⋮ that has scrolled with the page (group settings: "Archive, leave or
 * delete" opened over the middle of the screen). Use `useOverflowAnchor` / `useRowAnchors`, or
 * `measureAnchor` in the press handler.
 */
describe('every OverflowMenu passes an anchor', () => {
  const offenders: string[] = [];
  for (const file of files(SRC)) {
    const rel = file.slice(SRC.length + 1);
    const src = readFileSync(file, 'utf8');
    for (const m of src.matchAll(/<OverflowMenu\b([\s\S]*?)\/>/g)) {
      if (!(m[1] ?? '').includes('anchor=')) offenders.push(rel);
    }
  }
  it('has no menu without an anchor', () => {
    expect([...new Set(offenders)]).toEqual([]);
  });
  it('the Personal recurring rows measure their own ⋮', () => {
    const src = readFileSync(join(SRC, 'app/personal/recurring.tsx'), 'utf8');
    expect(src).toContain('useOverflowAnchor');
    expect(src).toContain('anchor={menu.anchor}');
  });
  it('group settings opens its ⋮ menus (exit actions, a member) as OverflowMenu, not a Sheet', () => {
    const src = readFileSync(join(SRC, 'app/group/[id]/settings.tsx'), 'utf8');
    expect(src).toContain('useRowAnchors');
    expect(/<Sheet\s+visible=\{(exitOpen|menuMember !== null)\}/.test(src)).toBe(false);
    expect(src).toMatch(/<OverflowMenu\s+visible=\{exitOpen\}/);
  });
  it('group settings measures the exit row and the header ⋮ at press time', () => {
    const src = readFileSync(join(SRC, 'app/group/[id]/settings.tsx'), 'utf8');
    expect(src).toContain("exitMenu.open('row'");
    expect(src).toContain("exitMenu.open('header'");
    expect(src).toMatch(/visible=\{exitOpen\}[\s\S]{0,80}anchor=\{exitMenu\.anchor\}/);
  });
});
