/**
 * The motion system lives in the shared components and their CSS, not in
 * screens. This guards that: the shared pieces reach for the motion tokens,
 * the motion block takes its timings from them (no literal durations), and
 * reduced motion is handled.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const css = read('../src/app/globals.css');
const tokens = read('../src/app/tokens.css');
const motion = css.slice(css.indexOf('Motion. One language'));

describe('motion tokens', () => {
  it('are generated into tokens.css', () => {
    for (const name of ['instant', 'fast', 'normal', 'slow', 'sheet']) {
      expect(tokens).toContain(`--w-duration-${name}:`);
    }
    for (const name of ['out', 'in', 'in-out', 'sheet', 'spring']) {
      expect(tokens).toContain(`--w-ease-${name}:`);
    }
  });

  it('are used by every shared surface in the motion block', () => {
    for (const selector of [
      '.btn:active',
      '.item:active',
      '.item {',
      '.vt[data-roll',
      '.toast {',
      'dialog.dlg {',
      'dialog.dlg.side',
      '.sk-list {',
      '::view-transition-new(.page)',
    ]) {
      const at = motion.indexOf(selector);
      expect(at, selector).toBeGreaterThan(-1);
      const rule = motion.slice(at, motion.indexOf('}', at));
      expect(rule, selector).toMatch(/var\(--w-(duration|ease)-|[0-9]+ms var\(--w-ease/);
    }
  });

  it('writes every transform through the reduced-motion multipliers', () => {
    const transforms = motion.match(/transform:[^;]*;/g) ?? [];
    for (const t of transforms) {
      if (t.includes('none')) continue;
      expect(t).toMatch(/--w-motion-(distance|scale)/);
    }
  });

  it('keeps considered reduced-motion fallbacks, not a blanket kill switch', () => {
    expect(css).toMatch(/prefers-reduced-motion: reduce[\s\S]*--w-motion-distance: 0/);
    expect(css).not.toMatch(/transition-duration: 0\.01ms/);
  });
});

describe('shared components', () => {
  it('Dialog is a native dialog, Shell wraps the canvas, toast leaves animated', () => {
    expect(read('../src/components/Dialog.tsx')).toContain('showModal()');
    expect(read('../src/components/Shell.tsx')).toContain('<ViewTransition');
    expect(read('../src/components/AppFrame.tsx')).toContain('data-leaving');
    expect(read('../src/components/Skeleton.tsx')).toContain('sk-list');
    expect(read('../next.config.ts')).toContain('viewTransition: true');
  });
});
