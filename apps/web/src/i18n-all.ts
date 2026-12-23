/**
 * All four tables at once, for the tests that compare them. Not for app code:
 * importing this from a page sends every language to every reader.
 */

import { en, Language, type WebStrings } from './i18n';
import { ar } from './i18n-ar';
import { hi } from './i18n-hi';
import { ta } from './i18n-ta';

export const STRINGS_BY_LANGUAGE: Record<Language, WebStrings> = {
  [Language.En]: en,
  [Language.Ta]: ta,
  [Language.Hi]: hi,
  [Language.Ar]: ar,
};
