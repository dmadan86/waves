import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const src = join(process.cwd(), 'src');
const files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((file) =>
  file.endsWith('.tsx'),
);

/** Where a JSX opening tag that starts at `start` ends. */
function tagEnd(code: string, start: number): number {
  let depth = 0;
  for (let i = start; i < code.length; i++) {
    if (code[i] === '{') depth++;
    else if (code[i] === '}') depth--;
    else if (code[i] === '>' && depth === 0) return i + 1;
  }
  return code.length;
}

/** Each `<name ...>` in the app, with its opening tag and everything up to its closing tag. */
function elements(name: string): { where: string; tag: string; body: string }[] {
  return files.flatMap((file) => {
    const code = readFileSync(join(src, file), 'utf8');
    return [...code.matchAll(new RegExp(`<${name}\\b`, 'g'))].map(({ index }) => {
      const end = tagEnd(code, index);
      const close = code[end - 2] === '/' ? end : code.indexOf(`</${name}>`, end);
      return {
        where: `${file}:${code.slice(0, index).split('\n').length}`,
        tag: code.slice(index, end),
        body: code.slice(end, close),
      };
    });
  });
}

// `onBrand` is navy in dark mode, because the dark-mode brand fill is a pale blue. These stay dark.
describe('onBrand ink', () => {
  it('is never put on a gradient wash, which stays deep in dark mode', () => {
    const washes = elements('Gradient').filter(({ tag }) => tag.includes('theme.gradient.'));
    expect(washes.length).toBeGreaterThan(4);
    expect(washes.filter(({ body }) => /\bonBrand\b/.test(body)).map((e) => e.where)).toEqual([]);
  });

  it('is never the icon colour of a primary button, whose label is white in both themes', () => {
    const buttons = elements('Button').filter(({ tag }) => !/\bvariant=/.test(tag));
    expect(buttons.length).toBeGreaterThan(20);
    expect(buttons.filter(({ tag }) => /\bonBrand\b/.test(tag)).map((e) => e.where)).toEqual([]);
  });
});
