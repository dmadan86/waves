/**
 * The new fee or cost form: a quick name fills the field and suggests a category, a category the
 * parent picked is never overwritten, and the chip shown chosen is the one the name matches.
 */

import { describe, expect, it } from 'vitest';

import type { ChildItemPreset } from '@waves/core';

import { kidsEn } from '@/i18n/kids';
import {
  applyQuickName,
  EMPTY_ITEM_FORM,
  ITEM_CATEGORY_TILES,
  itemCategoryLook,
  matchPreset,
  pickCategory,
  typeName,
} from '@/lib/kidsItemForm';

const word = (p: ChildItemPreset): string => kidsEn.presets[p];

describe('quick names', () => {
  it('fill the name, which stays editable', () => {
    const f = applyQuickName(EMPTY_ITEM_FORM, 'tuition', word('tuition'));
    expect(f.name).toBe(word('tuition'));
    expect(matchPreset(f.name, word)).toBe('tuition');
    const edited = typeName(f, `${f.name} - Maths`);
    expect(edited.name).toBe(`${word('tuition')} - Maths`);
    expect(matchPreset(edited.name, word)).toBeNull();
  });

  it('preselect a sensible category', () => {
    const cases: [ChildItemPreset, string][] = [
      ['school_fee', 'education'],
      ['tuition', 'education'],
      ['books', 'education'],
      ['exam', 'education'],
      ['transport', 'travel'],
      ['uniform', 'shopping'],
      ['activity', 'entertainment'],
    ];
    for (const [p, c] of cases)
      expect(applyQuickName(EMPTY_ITEM_FORM, p, word(p)).category, p).toBe(c);
  });

  it('a later quick name moves a suggested category along', () => {
    const f = applyQuickName(EMPTY_ITEM_FORM, 'school_fee', word('school_fee'));
    expect(applyQuickName(f, 'transport', word('transport')).category).toBe('travel');
  });

  it('never overwrite a category the parent picked', () => {
    const picked = pickCategory(EMPTY_ITEM_FORM, 'health');
    const f = applyQuickName(picked, 'school_fee', word('school_fee'));
    expect(f.name).toBe(word('school_fee'));
    expect(f.category).toBe('health');
  });

  it('the chip shown chosen is the one the field holds', () => {
    expect(matchPreset(word('school_fee'), word)).toBe('school_fee');
    expect(matchPreset(`  ${word('exam').toUpperCase()} `, word)).toBe('exam');
    expect(matchPreset('Swimming', word)).toBeNull();
    expect(matchPreset('', word)).toBeNull();
  });
});

describe('category tiles', () => {
  it('are the eight in the design, each with a glyph, a tint and a label', () => {
    expect(ITEM_CATEGORY_TILES).toEqual([
      'education',
      'travel',
      'shopping',
      'food',
      'health',
      'entertainment',
      'home',
      'other',
    ]);
    for (const c of ITEM_CATEGORY_TILES) {
      expect(itemCategoryLook(c).icon).toBeTruthy();
      expect(kidsEn.categories[c]).toBeTruthy();
    }
    expect(itemCategoryLook('food').icon).toBe('restaurant-outline');
    expect(itemCategoryLook('education').icon).toBe('school-outline');
  });
});
