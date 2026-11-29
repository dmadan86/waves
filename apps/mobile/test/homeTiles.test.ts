import { describe, expect, it } from 'vitest';

import { familyTileCaption } from '../src/lib/homeTiles';

describe('familyTileCaption', () => {
  it('says who owes whom, from the signed balance', () => {
    expect(familyTileCaption(500n)).toEqual({ kind: 'owed', amount: 500n });
    expect(familyTileCaption(-150n)).toEqual({ kind: 'owe', amount: 150n });
    expect(familyTileCaption(0n)).toEqual({ kind: 'settled', amount: 0n });
  });
});

import { STRINGS_BY_LANGUAGE } from '../src/i18n';

describe('home tile captions', () => {
  it.each(['en', 'ta', 'hi', 'ar'] as const)('%s: spent caption differs from left', (lang) => {
    const h = (
      STRINGS_BY_LANGUAGE as never as Record<string, { homeToday: Record<string, string> }>
    )[lang].homeToday;
    expect(h.spentMonth).toBeTruthy();
    expect(h.spentMonth).not.toBe(h.leftMonth);
    expect(h.dueOn).toContain('{date}');
    expect(h.needsYou).toBeTruthy();
  });
});
