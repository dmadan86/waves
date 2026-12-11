/**
 * The new fee or cost form, as pure rules: a quick name fills the name (which stays editable) and
 * suggests a category, unless the parent already chose one; the chip shown selected is the one
 * whose word the name is; a category tile is the parent's own choice and wins from then on.
 *
 * No React, so it is unit-tested directly (test/kidsItemForm.test.ts).
 */

import {
  CHILD_ITEM_PRESETS,
  CHILD_ITEM_CATEGORIES,
  CHILD_PRESET_CATEGORY,
  categoryOf,
  type ChildItemCategory,
  type ChildItemPreset,
  type TintName,
} from '@waves/core';

import type { IconName } from '@/lib/wizardIcons';

export interface ItemForm {
  readonly name: string;
  readonly category: ChildItemCategory | null;
  /** True once the parent tapped a category tile: a quick name no longer changes it. */
  readonly categoryPicked: boolean;
}

export const EMPTY_ITEM_FORM: ItemForm = { name: '', category: null, categoryPicked: false };

/** The quick name the field holds, if it is exactly one of them; else the name is the parent's own. */
export const matchPreset = (
  name: string,
  word: (p: ChildItemPreset) => string,
): ChildItemPreset | null => {
  const typed = name.trim().toLocaleLowerCase();
  if (!typed) return null;
  return CHILD_ITEM_PRESETS.find((p) => word(p).toLocaleLowerCase() === typed) ?? null;
};

export const typeName = (f: ItemForm, name: string): ItemForm => ({ ...f, name });

/** Tap a quick name: its word fills the field, and its category is suggested if none was picked. */
export const applyQuickName = (f: ItemForm, preset: ChildItemPreset, word: string): ItemForm => ({
  ...f,
  name: word,
  category: f.categoryPicked ? f.category : CHILD_PRESET_CATEGORY[preset],
});

/** Tap a category tile: that is the parent's choice from now on. */
export const pickCategory = (f: ItemForm, category: ChildItemCategory): ItemForm => ({
  ...f,
  category,
  categoryPicked: true,
});

/** The tiles, in the order the form shows them (four to a row). */
export const ITEM_CATEGORY_TILES: readonly ChildItemCategory[] = CHILD_ITEM_CATEGORIES;

/**
 * A category's glyph and tint: the expense catalog's own for every built-in, so a paid term looks
 * the same in Transactions. Education is not in that catalog, so it takes the school glyph.
 */
export const itemCategoryLook = (c: ChildItemCategory): { icon: IconName; tint: TintName } => {
  if (c === 'education') return { icon: 'school-outline', tint: 'sky' };
  const builtin = categoryOf(c);
  return { icon: builtin.icon as IconName, tint: builtin.tint };
};
