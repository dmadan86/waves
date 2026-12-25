/**
 * What must stay out of the first download. Every page once carried all four
 * languages, and the export pages the whole spreadsheet library, because one
 * plain `import` somewhere is all it takes.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { renderToReadableStream } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { LANGUAGES } from '../src/i18n';
import { STRINGS_BY_LANGUAGE } from '../src/i18n-all';
import { StringsProvider, useStrings } from '../src/i18n-context';

// The build gives app pages this version; plain Node resolution finds the older pages-router one.
vi.mock('next/dynamic', async () => {
  const app = await import('next/dist/shared/lib/app-dynamic');
  return { default: (app.default as { default?: unknown }).default ?? app.default };
});

const src = join(__dirname, '..', 'src');
const files = readdirSync(src, { recursive: true, encoding: 'utf8' })
  .filter((file) => /\.tsx?$/.test(file))
  .map((file) => ({
    file: file.replaceAll('\\', '/'),
    text: readFileSync(join(src, file), 'utf8'),
  }));

/** Files that import a module in a way that ships it with the importer. */
const importersOf = (specifier: RegExp): string[] =>
  files
    .filter(({ text }) =>
      [...text.matchAll(/^(?:import|export|\})[^;]*?from '([^']+)';/gms)].some((match) =>
        specifier.test(match[1]),
      ),
    )
    .map(({ file }) => file)
    .sort();

describe('what a page downloads', () => {
  it('names each other language only in its own provider', () => {
    expect(importersOf(/i18n-(ta|hi|ar)$/)).toEqual([
      'i18n-all.ts',
      'i18n-provider-ar.tsx',
      'i18n-provider-hi.tsx',
      'i18n-provider-ta.tsx',
    ]);
    expect(importersOf(/i18n-(all|provider-\w+)$/)).toEqual([]);
    expect(importersOf(/i18n-company-(pages-)?(ta|hi|ar)$/)).toEqual([
      'i18n-ar.ts',
      'i18n-company-ar.ts',
      'i18n-company-hi.ts',
      'i18n-company-ta.ts',
      'i18n-hi.ts',
      'i18n-ta.ts',
    ]);
  });

  it('ships the spreadsheet library only with the two pages that read a file', () => {
    expect(importersOf(/^xlsx/)).toEqual(['lib/company/import.ts', 'lib/groupImport.ts']);
  });
});

function Greeting() {
  const { t, language, locale } = useStrings();
  return <p lang={language}>{`${locale}|${t.home.elsewhere}`}</p>;
}

describe('the server still renders the page in the language it was asked for', () => {
  it.each(LANGUAGES)('%s', async (language) => {
    const errors: unknown[] = [];
    const stream = await renderToReadableStream(
      <StringsProvider language={language} locale={language}>
        <Greeting />
      </StringsProvider>,
      { onError: (error) => void errors.push(error) },
    );
    const html = await new Response(stream).text();
    expect(errors).toEqual([]);
    expect(html).toContain(`lang="${language}"`);
    expect(html).toContain(`${language}|${STRINGS_BY_LANGUAGE[language].home.elsewhere}`);
  });
});
