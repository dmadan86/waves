/** What the money calendar and the big bills list share: the money text, the tag wording and colour, and the add-a-bill route. */

import { format, money, type CurrencyCode } from '@waves/core';
import { useTheme } from '@waves/ui';

import { plural, useStrings } from '@/i18n';
import { usePersonalAmountsHidden } from '@/lib/amountsHidden';
import { type DueItem, type DueTag } from '@/lib/moneyCalendar';

/** Money in the default currency, masked when the person has hidden amounts. */
export function useDueMoney(dc: string): (minor: bigint, currency?: string) => string {
  const { locale } = useStrings();
  const { hidden } = usePersonalAmountsHidden();
  return (minor, currency = dc) =>
    hidden ? '••••' : format(money(minor, currency as CurrencyCode), { locale, trimZeros: true });
}

export function useTagText(): (item: DueItem, tag: DueTag) => string {
  const { t, locale } = useStrings();
  return (item, tag) => {
    switch (tag) {
      case 'overdue':
        return t.comingUp.tagOverdue;
      case 'auto':
        return t.comingUp.tagAuto;
      case 'setAside':
        return t.comingUp.tagSetAside;
      case 'renew':
        return t.comingUp.tagRenew;
      default:
        return item.inDays === 0
          ? t.comingUp.tagToday
          : plural(locale, item.inDays, t.personalHome.inDays).replace('{n}', String(item.inDays));
    }
  };
}

export function tagColor(theme: ReturnType<typeof useTheme>, tag: DueTag): string {
  if (tag === 'overdue') return theme.color.negative;
  if (tag === 'setAside') return theme.color.positive;
  if (tag === 'renew') return theme.color.brand;
  if (tag === 'inDays') return theme.color.warning;
  return theme.color.textMuted;
}

/** Adding a bill: the add-recurring form for Personal, the add-bills screen for a space. */
export function addBillRoute(groupId?: string): never {
  return (
    groupId
      ? `/group/${groupId}/add-bills`
      : { pathname: '/personal/entry', params: { repeats: '1', addRecurring: '1' } }
  ) as never;
}
