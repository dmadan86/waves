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

/** Menus still to migrate: their ⋮ is the shared Button (no ref) or a long press. Only ever shrinks. */
const LEGACY = [
  'components/company/AgentAccessSection.tsx',
  'components/company/DepartmentSheet.tsx',
  'components/company/CompanyCalendarAgenda.tsx',
];

/**
 * A menu opened from one row of a list (its `visible` is "some row is chosen": `x !== null`)
 * must drop from that row's own button. Without `anchor` it falls back to the header's top
 * right corner, hundreds of pixels from the row. Use `useOverflowAnchor` / `useRowAnchors`.
 */
describe('row-level OverflowMenu passes an anchor', () => {
  const offenders: string[] = [];
  for (const file of files(SRC)) {
    const rel = file.slice(SRC.length + 1);
    const src = readFileSync(file, 'utf8');
    for (const m of src.matchAll(/<OverflowMenu\b([\s\S]*?)\/>/g)) {
      const body = m[1] ?? '';
      const visible = /visible=\{([^}]*)\}/.exec(body)?.[1] ?? '';
      const rowLevel = /!== null/.test(visible) && !/anchor !== null|Anchor !== null/.test(visible);
      if (rowLevel && !body.includes('anchor=') && !LEGACY.includes(rel)) offenders.push(rel);
    }
  }
  it('has no row menu without an anchor outside the legacy list', () => {
    expect([...new Set(offenders)]).toEqual([]);
  });
  it('the legacy list only names files that still need it', () => {
    for (const rel of LEGACY) {
      const src = readFileSync(join(SRC, rel), 'utf8');
      expect(/<OverflowMenu\b(?![\s\S]*?anchor=)/.test(src), rel).toBe(true);
    }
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
});
