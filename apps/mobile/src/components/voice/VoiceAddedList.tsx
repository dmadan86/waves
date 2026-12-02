/**
 * The "Added" tab: what this voice session has added so far, newest first, as the
 * standard list rows. Tapping a row opens that expense. Held in memory by the screen.
 */

import { View } from 'react-native';

import { format, money } from '@waves/core';
import { Text, useTheme } from '@waves/ui';

import { CategoryBadge } from '@/components/Category';
import { ListCard, ListItem } from '@/components/standard/ListItem';
import { useStrings } from '@/i18n';
import type { SavedState } from '@/lib/followUpApply';
import { router } from '@/lib/navigation';

export function VoiceAddedList({
  items,
  groupName,
}: {
  items: readonly SavedState[];
  /** A group's name by id; empty when unknown. */
  groupName: (id: string | null) => string;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  if (items.length === 0) {
    return (
      <View style={{ paddingVertical: theme.spacing.xl }}>
        <Text tone="muted" align="center">
          {t.voiceScreen.addedEmpty}
        </Text>
      </View>
    );
  }
  return (
    <ListCard>
      {items.map((item, index) => (
        <ListItem
          key={item.id}
          divider={index > 0}
          leading={
            <CategoryBadge
              category={item.category}
              description={item.description}
              size={44}
              shape="square"
            />
          }
          title={item.description || t.voice.anExpense}
          subtitle={
            item.kind === 'group'
              ? groupName(item.groupId) || t.followUps.wherePersonal
              : t.followUps.wherePersonal
          }
          amount={format(money(item.amount, item.currency), { locale })}
          onPress={() =>
            item.kind === 'group' && item.groupId
              ? router.push(`/group/${item.groupId}/expense/${item.id}`)
              : router.push({ pathname: '/personal/entry', params: { id: item.id } })
          }
        />
      ))}
    </ListCard>
  );
}
