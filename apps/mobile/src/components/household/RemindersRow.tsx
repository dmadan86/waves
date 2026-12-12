/** The Family home's Reminders row (behind the `family_reminders` flag). */
import { Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { directionalIcon, iconSize, Text, useTheme } from '@waves/ui';

import { StandardCard } from '@/components/standard';
import { useStrings } from '@/i18n';
import { useFamilyRemindersEnabled } from '@/lib/familyReminders/enabled';
import { router } from '@/lib/navigation';

export function RemindersRow({ groupId }: { groupId: string }) {
  const theme = useTheme();
  const { t } = useStrings();
  const r = t.reminders;
  if (!useFamilyRemindersEnabled()) return null;
  return (
    <StandardCard style={{ padding: 0 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${r.title}. ${r.rowSub}`}
        testID="family-reminders-row"
        onPress={() => router.push({ pathname: '/reminders', params: { space: groupId } })}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.spacing.md,
          padding: theme.spacing.lg,
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <Ionicons name="alarm-outline" size={iconSize.md} color={theme.color.brand} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontWeight: '700' }} numberOfLines={1}>
            {r.title}
          </Text>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {r.rowSub}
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
