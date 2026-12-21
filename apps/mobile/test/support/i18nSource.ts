import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The i18n tables as one source text: `index.ts` (types + English) plus the lazily loaded ta/hi/ar modules. */
export const I18N_FILES = ['index', 'askEn', 'ta', 'hi', 'ar'] as const;

export function i18nSource(): string {
  return I18N_FILES.map((f) =>
    readFileSync(join(__dirname, `../../src/i18n/${f}.ts`), 'utf8'),
  ).join('\n');
}
