/**
 * Accessibility guards (docs/a11y/audit-2026-11-30.md).
 *
 * 1. Text tokens keep WCAG AA (4.5:1) on every surface they sit on, in both themes.
 * 2. An icon-only Pressable carries a label, or is hidden from the screen reader on purpose.
 * 3. A Chip is its own button: wrapping it in a Pressable made two focus stops, no state.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { darkTheme, lightTheme, type Theme } from '@waves/ui/themes';
import { describe, expect, it } from 'vitest';

import { sourcePath } from './support/sourcePaths';

function lum(hex: string): number {
  const c = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}
export function contrast(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

const TEXT_TOKENS = [
  'text',
  'textMuted',
  'textFaint',
  'brand',
  'warning',
  'negativeText',
  'incomeText',
  'expenseText',
] as const;

describe.each([lightTheme, darkTheme] as Theme[])('contrast: $scheme', (theme) => {
  for (const token of TEXT_TOKENS) {
    for (const bg of ['bg', 'surface', 'surfaceMuted'] as const) {
      // Dark theme paints these on night surfaces; light-theme `warning`/`brand` too.
      it(`${token} on ${bg} >= 4.5`, () => {
        expect(contrast(theme.color[token], theme.color[bg])).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
  it('tint inks clear 4.5 on their own fill', () => {
    for (const pair of Object.values(theme.tint)) {
      expect(contrast(pair.ink, pair.bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(pair.inkMuted, pair.bg)).toBeGreaterThanOrEqual(4.5);
    }
  });
  // Pass 2: the pairs buttons and status text are actually drawn in.
  it('ink on its fill clears 4.5 (buttons, status text)', () => {
    const c = theme.color;
    const pairs: [string, string, string][] = [
      ['onBrand', c.onBrand, c.brand],
      ['onButtonPrimary', c.onButtonPrimary, c.buttonPrimary],
      ['onBrand on danger fill', c.onBrand, c.negativeText],
      ['negativeText (tone="negative") on bg', c.negativeText, c.bg],
      ['negativeText on surface', c.negativeText, c.surface],
      ['negativeText on negativeSoft', c.negativeText, c.negativeSoft],
      ['positive on bg', c.positive, c.bg],
      ['positive on surface', c.positive, c.surface],
    ];
    for (const [name, fg, bg] of pairs) {
      expect(contrast(fg, bg), name).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('picked-row check mark is legible on its accent', () => {
    expect(contrast(theme.color.onPickedAccent, theme.color.pickedAccent)).toBeGreaterThanOrEqual(
      4.5,
    );
  });
});

const SRC = join(process.cwd(), 'src');
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx$/.test(name) ? [path] : [];
  });
}
const files = sources(SRC).map((p) => [sourcePath(SRC, p), readFileSync(p, 'utf8')] as const);

/** Opening tag text and body of every `<Pressable ...>...</Pressable>`. */
function pressables(text: string): { tag: string; body: string; line: number }[] {
  const out: { tag: string; body: string; line: number }[] = [];
  const re = /<Pressable\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    let depth = 0;
    let j = m.index + m[0].length;
    for (; j < text.length; j++) {
      const c = text[j];
      if (c === '{') depth++;
      else if (c === '}') depth--;
      else if (c === '>' && depth === 0 && text[j - 1] !== '=') break;
    }
    const close = text.indexOf('</Pressable>', j);
    if (close < 0 || close - j > 1500) continue;
    out.push({
      tag: text.slice(m.index, j),
      body: text.slice(j, close),
      line: text.slice(0, m.index).split('\n').length,
    });
  }
  return out;
}

describe('pressables', () => {
  it('icon-only Pressable has a label or is hidden from the screen reader', () => {
    const bad: string[] = [];
    for (const [file, text] of files) {
      for (const p of pressables(text)) {
        if (
          /accessibilityLabel|aria-label|accessible=\{false\}|accessibilityElementsHidden|\{\.\.\./.test(
            p.tag,
          )
        )
          continue;
        // Inside a hidden wrapper (the row's own "more" action covers it): not a focus stop.
        const before = text.slice(Math.max(0, text.indexOf(p.tag) - 400), text.indexOf(p.tag));
        if (
          /accessibilityElementsHidden|importantForAccessibility="no-hide-descendants"/.test(before)
        )
          continue;
        if (
          /<(Ionicons|Image|Avatar)\b/.test(p.body) &&
          !/<(Text|AppText)\b|\bt\.|\{label\}|\{title\}/.test(p.body)
        )
          bad.push(`${file}:${p.line}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('no Chip is wrapped in a Pressable', () => {
    const bad: string[] = [];
    for (const [file, text] of files)
      for (const p of pressables(text))
        if (/^\s*<Chip\b/.test(p.body)) bad.push(`${file}:${p.line}`);
    expect(bad).toEqual([]);
  });
});

describe('pass 2 source rules', () => {
  it('nothing turns off font scaling', () => {
    const bad = files.filter(([, text]) => /allowFontScaling=\{false\}/.test(text)).map(([f]) => f);
    expect(bad).toEqual([]);
  });

  it('a Pressable drawn under 44dp has hitSlop (or a floor of its own)', () => {
    const bad: string[] = [];
    for (const [file, text] of files) {
      if (/^(demo|dev)\//.test(file)) continue;
      for (const p of pressables(text)) {
        if (/hitSlop|accessible=\{false\}|accessibilityElementsHidden/.test(p.tag)) continue;
        const h = p.tag.match(/\bheight\s*:\s*(\d+)\b/);
        // A fixed height under 44 also clips a larger font: use minHeight and hitSlop.
        if (h && +h[1]! >= 28 && +h[1]! < 44) bad.push(`${file}:${p.line} height ${h[1]}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('every Pressable has a role', () => {
    const bad: string[] = [];
    for (const [file, text] of files) {
      if (/^(demo|dev)\//.test(file)) continue;
      for (const p of pressables(text)) {
        if (
          /accessibilityRole|\brole=|\{\.\.\.|accessible=\{false\}|accessibilityElementsHidden/.test(
            p.tag,
          )
        )
          continue;
        // A scrim that only swallows touches (a sheet's backdrop) is not a control.
        if (/onPress=\{\(\) => \{\}\}/.test(p.tag)) continue;
        bad.push(`${file}:${p.line}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
