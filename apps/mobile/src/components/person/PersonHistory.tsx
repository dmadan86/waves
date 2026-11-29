/**
 * One merged history with a person: every bill you share across all your shared
 * groups, newest first, the group named as a small tag under each. Local mirror
 * only; tapping a bill opens it in its own group.
 */
import { useMemo } from 'react';
import { View } from 'react-native';

import { format, money, type CurrencyCode } from '@waves/core';
import { Text, useTheme } from '@waves/ui';

import { CategoryBadge } from '@/components/Category';
import { LIST_TILE, ListCard, ListItem } from '@/components/standard';
import { expenseTitle } from '@/data/expenseTitle';
import { useMyTimeline } from '@/data/hooks';
import { useStrings } from '@/i18n';
import { personHistory } from '@/lib/friendHistory';
import { router } from '@/lib/navigation';

/** Bills drawn before the rest are left to the groups. */
const SHOWN = 8;

export function PersonHistory({
  pairs,
}: {
  pairs: readonly { groupId: string; otherMemberId: string }[];
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const timeline = useMyTimeline();
  const rows = useMemo(
    () => personHistory(timeline.data, pairs).slice(0, SHOWN),
    [timeline.data, pairs],
  );
  if (rows.length === 0) return null;
  return (
    <View style={{ gap: theme.spacing.sm }}>
      <Text variant="subheading">{t.person.history}</Text>
      <ListCard>
        {rows.map((entry, i) => (
          <ListItem
            key={entry.id}
            divider={i > 0}
            title={expenseTitle(entry.description, entry.category, t, entry.categoryMeta)}
            subtitle={`${entry.day} · ${entry.groupName}`}
            leading={
              <CategoryBadge
                category={entry.category}
                meta={entry.categoryMeta}
                description={entry.description}
                size={LIST_TILE - 8}
              />
            }
            amount={format(money(entry.amount, entry.currency as CurrencyCode), { locale })}
            onPress={() => router.push(`/group/${entry.groupId}/expense/${entry.id}`)}
          />
        ))}
      </ListCard>
    </View>
  );
}
