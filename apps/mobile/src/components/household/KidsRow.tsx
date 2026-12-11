/** The household home's Kids row: opens the group's own children (never Personal's). */
import { Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { directionalIcon, iconSize, Text, useTheme } from '@waves/ui';

import { useKids } from '@/data/kids';
import { StandardCard } from '@/components/standard';
import { plural, useStrings } from '@/i18n';
import { router } from '@/lib/navigation';

export function KidsRow({ groupId }: { groupId: string }) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const k = t.kids;
  const count = useKids(groupId).length;
  const sub = count === 0 ? k.accountsCardSub : plural(locale, count, k.childrenCount);
  return (
    <StandardCard style={{ padding: 0 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${k.kids}. ${sub}`}
        onPress={() => router.push({ pathname: '/kids', params: { space: groupId } })}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.spacing.md,
          padding: theme.spacing.lg,
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <Ionicons name="school-outline" size={iconSize.md} color={theme.color.brand} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontWeight: '700' }} numberOfLines={1}>
            {k.kids}
          </Text>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {sub}
          </Text>
        </View>
        <Ionicons
          name={directionalIcon('chevron-forward')}
          size={iconSize.sm}
          color={theme.color.textMuted}
        />
      </Pressable>
    </StandardCard>
  );
}
