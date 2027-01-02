/**
 * Every language says everything.
 *
 * A missing key is not a crash — it is `undefined` rendered as a blank space on
 * one screen in one language, which is exactly the kind of thing that ships.
 * TypeScript catches a missing *top-level* key because `UiStrings` is a closed
 * interface, but it cannot catch a string left in English by accident, and it
 * cannot catch a category map that quietly lost an entry.
 */

import { describe, expect, it, vi } from 'vitest';

vi.mock('expo-localization', () => ({ getLocales: () => [{ languageCode: 'en' }] }));

const { STRINGS_BY_LANGUAGE, RTL_LANGUAGES } = await import('../src/i18n');

const LANGUAGES = ['en', 'ta', 'hi', 'ar', 'de', 'id'] as const;

describe('the string tables', () => {
  it('has every language', () => {
    expect(Object.keys(STRINGS_BY_LANGUAGE).sort()).toEqual([...LANGUAGES].sort());
  });

  it('gives every language every key', () => {
    const pluralKeys = new Set(['zero', 'one', 'two', 'few', 'many', 'other']);
    const keyPaths = (node: unknown, prefix = ''): string[] => {
      if (!node || typeof node !== 'object') return [];
      const entries = Object.entries(node);
      // Arabic has additional plural forms; the message key must still match.
      if (
        entries.some(([key]) => key === 'other') &&
        entries.every(([key, value]) => pluralKeys.has(key) && typeof value === 'string')
      ) {
        return [];
      }
      return entries
        .flatMap(([key, value]) => {
          const path = prefix ? `${prefix}.${key}` : key;
          return [path, ...keyPaths(value, path)];
        })
        .sort();
    };
    const english = keyPaths(STRINGS_BY_LANGUAGE.en);
    for (const language of LANGUAGES) {
      expect(keyPaths(STRINGS_BY_LANGUAGE[language]), language).toEqual(english);
    }
  });

  it('localizes calm credit offers and keeps the reward count', async () => {
    const { fill } = await import('../src/i18n');
    for (const language of LANGUAGES) {
      const strings = STRINGS_BY_LANGUAGE[language].rewardedAds;
      expect(strings).not.toHaveProperty('entryVoice');
      expect(strings).not.toHaveProperty('entryScan');
      for (const key of ['outOfCredits', 'watchShort', 'goPro'] as const) {
        expect(strings[key].trim(), `${language}.${key}`).not.toBe('');
        if (language !== 'en') {
          expect(strings[key], `${language}.${key}`).not.toBe(
            STRINGS_BY_LANGUAGE.en.rewardedAds[key],
          );
        }
      }
      expect(strings.watchShort, language).toContain('{count}');
      expect(fill(strings.watchShort, { count: 7 }), language).toContain('+7');
    }
    expect(STRINGS_BY_LANGUAGE.en.rewardedAds.outOfCredits).toBe('Out of credits');
    expect(STRINGS_BY_LANGUAGE.en.rewardedAds.watchShort).toBe('Watch a short ad (+{count})');
    expect(STRINGS_BY_LANGUAGE.en.rewardedAds.goPro).toBe('Go Pro');
    expect(STRINGS_BY_LANGUAGE.en.planScreen.freeFeatureAds).toBe(
      'AI voice and scans use credits — earn them free from Home',
    );
  });

  it('gives every language every category', () => {
    const categories = Object.keys(STRINGS_BY_LANGUAGE.en.categories).sort();
    for (const language of LANGUAGES) {
      expect(Object.keys(STRINGS_BY_LANGUAGE[language].categories).sort(), language).toEqual(
        categories,
      );
    }
  });

  it('leaves nothing blank', () => {
    for (const language of LANGUAGES) {
      for (const [key, value] of Object.entries(STRINGS_BY_LANGUAGE[language])) {
        if (typeof value === 'string') {
          expect(value.trim(), `${language}.${key}`).not.toBe('');
        }
      }
      for (const [key, value] of Object.entries(STRINGS_BY_LANGUAGE[language].categories)) {
        expect(value.trim(), `${language}.categories.${key}`).not.toBe('');
      }
    }
  });

  it('gives every language three onboarding cards, filled in', () => {
    // These were literals inside `Onboarding.tsx` until Arabic arrived, which
    // meant the very first screen of the app was in English whatever the phone
    // said — and told the reader about rupees and UPI apps.
    for (const language of LANGUAGES) {
      const cards = STRINGS_BY_LANGUAGE[language].onboarding;
      expect(cards, language).toHaveLength(3);
      for (const [index, card] of cards.entries()) {
        expect(card.title.trim(), `${language}.onboarding[${index}].title`).not.toBe('');
        expect(card.body.trim(), `${language}.onboarding[${index}].body`).not.toBe('');
      }
    }
  });

  it('does not name one country’s payment rail on the first screen', () => {
    // "your UPI app" is the wrong first sentence for somebody in Dubai or São
    // Paulo, and the onboarding runs before anybody has chosen a country.
    for (const language of LANGUAGES) {
      for (const card of STRINGS_BY_LANGUAGE[language].onboarding) {
        expect(card.body, language).not.toMatch(/\bUPI\b/i);
        expect(card.body, language).not.toMatch(/rupee/i);
      }
    }
  });

  it('keeps the placeholder in the plural that carries a count', () => {
    // `acrossGroups` is a plural now; its `other` form interpolates {n}. A
    // translation that drops it renders "across groups" and the number simply
    // disappears. (Arabic's `one`/`two` spell the count out and rightly have
    // no {n}, so only the always-numeric `other` form is checked.)
    for (const language of LANGUAGES) {
      expect(STRINGS_BY_LANGUAGE[language].acrossGroups.other, language).toContain('{n}');
    }
  });

  it('uses the same person-name example across add, merge and group people fields', () => {
    const examples = {
      en: 'e.g. Alex',
      ta: 'எ.கா. அலெக்ஸ்',
      hi: 'जैसे एलेक्स',
      ar: 'مثال: أليكس',
      de: 'z. B. Alex',
      id: 'mis. Alex',
    } as const;

    for (const language of LANGUAGES) {
      expect(STRINGS_BY_LANGUAGE[language].addPerson.namePlaceholder, language).toBe(
        examples[language],
      );
      expect(STRINGS_BY_LANGUAGE[language].mergePeople.namePlaceholder, language).toBe(
        examples[language],
      );
      expect(STRINGS_BY_LANGUAGE[language].people.namePlaceholder, language).toBe(
        examples[language],
      );
    }
  });

  it('actually translated every language rather than copying English', () => {
    // The failure this catches is a half-done language: the table exists, the
    // keys are all there, and half the app is still in English. It went
    // unnoticed for three milestones because `ta` and `hi` opened with a
    // `...en` spread — every key they forgot compiled, passed the key test
    // above, and shipped in English. The spread is gone; this is the check
    // that says so out loud.
    const english = STRINGS_BY_LANGUAGE.en;
    for (const language of ['ta', 'hi', 'ar'] as const) {
      const table = STRINGS_BY_LANGUAGE[language];
      const untranslated = Object.keys(english).filter(
        (key) =>
          typeof english[key as keyof typeof english] === 'string' &&
          english[key as keyof typeof english] === table[key as keyof typeof table],
      );
      expect(untranslated, language).toEqual([]);

      const categories = Object.keys(english.categories).filter(
        (key) =>
          english.categories[key as keyof typeof english.categories] ===
          table.categories[key as keyof typeof table.categories],
      );
      expect(categories, `${language}.categories`).toEqual([]);

      // Onboarding is the first screen anybody sees, and the easiest to leave
      // in English because it is the furthest from the code being changed.
      for (const [index, card] of table.onboarding.entries()) {
        expect(card.title, `${language}.onboarding[${index}]`).not.toBe(
          english.onboarding[index]?.title,
        );
      }
    }
  });

  it('writes each language in its own script, not transliterated', () => {
    expect(STRINGS_BY_LANGUAGE.ta.settleUp).toMatch(/\p{Script=Tamil}/u);
    expect(STRINGS_BY_LANGUAGE.hi.settleUp).toMatch(/\p{Script=Devanagari}/u);
    expect(STRINGS_BY_LANGUAGE.ar.settleUp).toMatch(/\p{Script=Arabic}/u);
  });

  it('knows which languages read right to left', () => {
    expect(RTL_LANGUAGES).toEqual(['ar']);
  });
});

/**
 * The plural rules are ours, not the platform's.
 *
 * `Intl.PluralRules` is absent from the Hermes build this app ships on: the
 * constructor throws, the old helper caught it, and every plural in the app
 * quietly rendered its `other` form. The home screen read "across 1 groups" and
 * nothing in CI could see it, because Node has full ICU and always answered
 * correctly. These run against the rules directly for that reason.
 */
describe('plural rules', () => {
  it('picks singular for one, in every language that has one', async () => {
    const { plural } = await import('../src/i18n');
    expect(plural('en', 1, { one: '{n} change', other: '{n} changes' })).toBe('1 change');
    expect(plural('en-US', 1, { one: '{n} change', other: '{n} changes' })).toBe('1 change');
    expect(plural('ta', 1, { one: 'one', other: 'many' })).toBe('one');
    expect(plural('hi', 1, { one: 'one', other: 'many' })).toBe('one');
    expect(plural('ar', 1, { one: 'one', other: 'many' })).toBe('one');
  });

  it('picks the plural for everything else', async () => {
    const { plural } = await import('../src/i18n');
    for (const count of [0, 2, 5, 21, 100]) {
      expect(plural('en', count, { one: 'one', other: 'many' })).toBe('many');
    }
  });

  it('follows Hindi in treating zero as singular', async () => {
    const { plural } = await import('../src/i18n');
    expect(plural('hi', 0, { one: 'one', other: 'many' })).toBe('one');
    expect(plural('en', 0, { one: 'one', other: 'many' })).toBe('many');
  });

  it('walks all six Arabic categories', async () => {
    const { plural } = await import('../src/i18n');
    const forms = {
      zero: 'zero',
      one: 'one',
      two: 'two',
      few: 'few',
      many: 'many',
      other: 'other',
    };
    expect(plural('ar', 0, forms)).toBe('zero');
    expect(plural('ar', 1, forms)).toBe('one');
    expect(plural('ar', 2, forms)).toBe('two');
    expect(plural('ar', 3, forms)).toBe('few');
    expect(plural('ar', 10, forms)).toBe('few');
    expect(plural('ar', 11, forms)).toBe('many');
    expect(plural('ar', 99, forms)).toBe('many');
    expect(plural('ar', 100, forms)).toBe('other');
  });

  it('still renders a sentence when the platform has no Intl at all', async () => {
    const { plural } = await import('../src/i18n');
    // Hermes does not merely get this wrong — it does not define it, and the
    // constructor throws. Standing that up here is the only way CI can see what
    // a phone sees, because Node ships full ICU and always answers.
    const intl = Intl as unknown as Record<string, unknown>;
    const original = intl.PluralRules;
    delete intl.PluralRules;
    try {
      expect(plural('en', 1, { one: '{n} change', other: '{n} changes' })).toBe('1 change');
      expect(plural('ar', 2, { one: 'one', two: 'two', other: 'other' })).toBe('two');
    } finally {
      intl.PluralRules = original;
    }
  });
});

/**
 * The placeholder a plural form is allowed to carry.
 *
 * `plural()` substitutes exactly one token — `{n}` — with the formatted count.
 * Every other `{...}` in a string is a manual `.replace` the caller does by
 * hand, which is a perfectly good convention and the reason this is easy to get
 * wrong: `{count}` reads more naturally, it is used correctly in a dozen
 * non-plural strings, and a plural form that carries it renders the braces
 * *literally* on the screen. It shipped once, in four languages at once —
 * "Found {count} payments" — and nothing typed, linted or tested caught it,
 * because a string is a string.
 */
describe('plural forms interpolate the count', () => {
  /** Walk every string in the table, remembering the path to each. */
  function* strings(node: unknown, path: string): Generator<[string, string]> {
    if (typeof node === 'string') {
      yield [path, node];
      return;
    }
    if (node && typeof node === 'object') {
      for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
        yield* strings(value, path ? `${path}.${key}` : key);
      }
    }
  }

  /**
   * A plural table: an object whose keys are all CLDR categories and that has
   * an `other`. Recognised by shape rather than by a list of known keys, so a
   * plural form added tomorrow is covered the day it is added.
   */
  const CATEGORIES = new Set(['zero', 'one', 'two', 'few', 'many', 'other']);
  function* pluralForms(node: unknown, path: string): Generator<[string, Record<string, string>]> {
    if (!node || typeof node !== 'object') return;
    const entries = Object.entries(node as Record<string, unknown>);
    const isPlural =
      entries.length > 0 &&
      entries.every(([key, value]) => CATEGORIES.has(key) && typeof value === 'string') &&
      Object.prototype.hasOwnProperty.call(node, 'other');
    if (isPlural) {
      yield [path, node as Record<string, string>];
      return;
    }
    for (const [key, value] of entries) {
      yield* pluralForms(value, path ? `${path}.${key}` : key);
    }
  }

  for (const language of LANGUAGES) {
    it(`uses {n}, never {count}, in ${language}`, () => {
      const offenders: string[] = [];
      for (const [path, forms] of pluralForms(STRINGS_BY_LANGUAGE[language], '')) {
        for (const [category, text] of Object.entries(forms)) {
          if (text.includes('{count}')) offenders.push(`${path}.${category}`);
        }
      }
      expect(offenders, `these plural forms would render "{count}" literally`).toEqual([]);
    });
  }

  it('finds the plural tables it is meant to be checking', () => {
    // A walker that silently matched nothing would make every assertion above
    // pass for ever. This is the canary on it.
    const found = [...pluralForms(STRINGS_BY_LANGUAGE.en, '')];
    expect(found.length).toBeGreaterThan(20);
    expect(found.map(([path]) => path)).toContain('smsInbox.selected');
  });

  it('leaves manual placeholders in ordinary strings alone', () => {
    // `{count}` is correct in a string a caller replaces by hand — this is only
    // ever about the forms `plural()` itself renders.
    const manual = [...strings(STRINGS_BY_LANGUAGE.en, '')].filter(([, text]) =>
      text.includes('{count}'),
    );
    expect(manual.length).toBeGreaterThan(0);
  });
});

/**
 * Sections shipped English-first on purpose, whose ta/hi/ar tables carry the
 * English as a placeholder until the translation pass. Only ever shrinks: a
 * section leaves this list when it is translated.
 */
const OWED_TRANSLATIONS: readonly string[] = [
  // Group Photos tab (A88): English only while the screens settle.
  'photos.',
  // Home's Recurring payments, Loans, Investments and Goals (English-first phase).
  'recurringPay.',
];

describe('translation hygiene', () => {
  type Leaves = Record<string, string>;
  const flatten = (node: unknown, path = '', out: Leaves = {}): Leaves => {
    if (typeof node === 'string') out[path] = node;
    else if (node && typeof node === 'object') {
      for (const [key, value] of Object.entries(node))
        flatten(value, path ? `${path}.${key}` : key, out);
    }
    return out;
  };
  const placeholders = (text: string) =>
    [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
  const en = flatten(STRINGS_BY_LANGUAGE.en);

  for (const language of ['ta', 'hi', 'ar', 'de', 'id'] as const) {
    const table = flatten(STRINGS_BY_LANGUAGE[language]);

    it(`${language} keeps every placeholder English has`, () => {
      const bad: string[] = [];
      for (const [key, english] of Object.entries(en)) {
        const text = table[key];
        if (text === undefined) continue; // plural forms a language does not use
        // Singular and dual forms may spell the number out ("one", "two") instead of {n}.
        const wordNumber = /\.(zero|one|two)$/.test(key);
        const want = placeholders(english).filter((name) => !(wordNumber && name === 'n'));
        const got = placeholders(text).filter((name) => !(wordNumber && name === 'n'));
        if (want.join() !== got.join()) bad.push(`${key}: ${english} -> ${text}`);
      }
      expect(bad).toEqual([]);
    });

    it(`${language} has no sentence left in English`, () => {
      const left = Object.entries(table)
        .filter(
          ([key, text]) =>
            !OWED_TRANSLATIONS.some((prefix) => key.startsWith(prefix)) &&
            en[key] === text &&
            /^[A-Za-z][A-Za-z,.'’ -]*( [A-Za-z,.'’-]+){3,}/.test(text),
        )
        .map(([key]) => key);
      expect(left).toEqual([]);
      // Plural forms English lacks (Arabic zero/two/few/many) must not be pasted English either.
      const pasted = Object.entries(table)
        .filter(([key, text]) => !(key in en) && /[A-Za-z]+ [a-z]+ [a-z]+ [a-z]+/.test(text))
        .map(([key]) => key);
      expect(pasted).toEqual([]);
    });
  }

  it('Arabic uses the same Western digits as the rest of the app', () => {
    const eastern = Object.entries(flatten(STRINGS_BY_LANGUAGE.ar))
      .filter(([, text]) => /[٠-٩]/.test(text))
      .map(([key]) => key);
    expect(eastern).toEqual([]);
  });
});
