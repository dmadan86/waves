/** The first statement is free: which mode and which line a person gets, in every language. */

import { describe, expect, it } from 'vitest';

import { LANGUAGES, STRINGS_BY_LANGUAGE } from '@/i18n';
import { importMode, pickerNote } from '@/lib/statementImport/freeFirst';

describe('statement import mode', () => {
  it('Pro is full, Free with the free one open is free-first, Free after it is the teaser', () => {
    expect(importMode(true, false)).toBe('full');
    expect(importMode(true, true)).toBe('full');
    expect(importMode(false, true)).toBe('free-first');
    expect(importMode(false, false)).toBe('teaser');
  });

  it('says "first statement is free" only while it is on offer, the old note after, nothing for Pro', () => {
    const s = STRINGS_BY_LANGUAGE.en.statementImport;
    expect(pickerNote('free-first', s.freeFirst, s.freeNote)).toBe('Your first statement is free');
    expect(pickerNote('teaser', s.freeFirst, s.freeNote)).toBe(s.freeNote);
    expect(pickerNote('full', s.freeFirst, s.freeNote)).toBeNull();
  });

  it('has the free line and the Pro upsell in en, ta, hi and ar', () => {
    for (const language of LANGUAGES) {
      const s = STRINGS_BY_LANGUAGE[language].statementImport;
      expect(s.freeFirst.length).toBeGreaterThan(0);
      expect(s.freeFirstUpsell.length).toBeGreaterThan(0);
    }
    expect(STRINGS_BY_LANGUAGE.en.statementImport.freeFirstUpsell).toBe(
      'Import every month with Pro',
    );
  });
});
