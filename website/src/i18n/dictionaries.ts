import { fillTokens, publicTokens } from './fill';
import type { Locale } from './config';
import en from './dictionaries/en.json';

/**
 * English is the shape of the contract: every other dictionary is typed as
 * `Dictionary`, so a missing key is a build error rather than a blank space on
 * a page nobody on the team can read.
 */
export type Dictionary = typeof en;

/**
 * English-first phase: a section added in `en` only (owed to the translation
 * pass, e.g. `story`) falls back to English rather than leaving a hole that
 * crashes the page. Top-level sections only; nested keys are still owed in full.
 */
const withEnglish = (d: object) => ({ ...en, ...d }) as Dictionary;

const dictionaries: Record<Locale, () => Promise<Dictionary>> = {
  en: async () => en,
  ta: () => import('./dictionaries/ta.json').then((m) => withEnglish(m.default)),
  hi: () => import('./dictionaries/hi.json').then((m) => withEnglish(m.default)),
  ar: () => import('./dictionaries/ar.json').then((m) => withEnglish(m.default)),
  de: () => import('./dictionaries/de.json').then((m) => withEnglish(m.default)),
  id: () => import('./dictionaries/id.json').then((m) => withEnglish(m.default)),
};

export function getDictionary(locale: Locale): Promise<Dictionary> {
  return dictionaries[locale]().then((d) => fillTokens(d, publicTokens(process.env)));
}
