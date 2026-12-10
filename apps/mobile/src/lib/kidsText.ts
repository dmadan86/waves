/** Words for Kids: an item's display name and the due-soon line. */
import type { ChildItem, ChildItemPreset } from '@waves/core';

import { fill } from '@/i18n';
import type { KidsStrings } from '@/i18n/kids';
import type { IconName } from '@/lib/wizardIcons';
import type { DueTerm } from '@/lib/kidsPlan';

export const CHILD_PRESET_ICON: Record<ChildItemPreset, IconName> = {
  school_fee: 'school-outline',
  tuition: 'book-outline',
  transport: 'bus-outline',
  books: 'library-outline',
  uniform: 'shirt-outline',
  activity: 'football-outline',
  exam: 'create-outline',
};

/** The parent's own name, else the preset's word. */
export const itemName = (k: KidsStrings, item: Pick<ChildItem, 'name' | 'preset'>): string =>
  item.name || (item.preset ? k.presets[item.preset] : k.otherLabel);

export const itemIcon = (item: Pick<ChildItem, 'preset'>): IconName =>
  item.preset ? CHILD_PRESET_ICON[item.preset] : 'pricetag-outline';

/** "School fee · Term 1". */
export const termTitle = (k: KidsStrings, d: Pick<DueTerm, 'item' | 'term'>): string =>
  [itemName(k, d.item), d.term.name].filter(Boolean).join(' · ');

export function dueText(k: KidsStrings, d: DueTerm): string {
  const name = termTitle(k, d);
  if (d.inDays === 0) return fill(k.dueToday, { name });
  return d.inDays > 0
    ? fill(k.dueIn, { name, n: d.inDays })
    : fill(k.overdueBy, { name, n: -d.inDays });
}
