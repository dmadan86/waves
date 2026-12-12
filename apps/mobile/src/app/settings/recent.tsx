/**
 * How many recent expenses the watch shows.
 *
 * A short preference screen — pick 3, 5, or 10. The value is device-local
 * (AsyncStorage via useRecentCount) and is relayed to a paired watch by the
 * watch bridge.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, ScrollView, View } from 'react-native';

import { RECENT_COUNT_OPTIONS, type RecentCount } from '@waves/core';
import { Card, Divider, Screen, Text, iconSize, useTabBarClearance, useTheme } from '@waves/ui';

import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { PlainHeader } from '@/components/standard/PlainHeader';
import { useStrings } from '@/i18n';
import { useRecentCount } from '@/lib/recentCount';

export default function RecentSettingsScreen() {
  const theme = useTheme();
  const clearance = useTabBarClearance();
  const [collapseRef, collapse] = useCollapsingTitle();
  const { t } = useStrings();
  const { count, setCount } = useRecentCount();

  return (
    <Screen edges={[]}>
      <PlainHeader title={t.recent.title} collapse={collapse} />

      <ScrollView
        ref={collapseRef}
        scrollEventThrottle={16}
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.xl,
          paddingBottom: clearance,
          paddingTop: theme.spacing.lg,
          gap: theme.spacing.xl,
        }}
        showsVerticalScrollIndicator={false}
      >
        <LargeTitle collapse={collapse} title={t.recent.title} />
        <Text variant="body" tone="muted">
          {t.recent.intro}
        </Text>

        <View style={{ gap: theme.spacing.md }}>
          <Text variant="caption" tone="muted">
            {t.recent.countLabel}
          </Text>
          <Card padded={false} style={{ overflow: 'hidden' }}>
            {RECENT_COUNT_OPTIONS.map((option: RecentCount, index) => {
              const selected = count === option;
              const label = t.recent.countOption.replace('{count}', String(option));
              return (
                <View key={option}>
                  {index > 0 ? <Divider /> : null}
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    accessibilityLabel={label}
                    onPress={() => void setCount(option)}
                    style={({ pressed }) => ({
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: theme.spacing.md,
                      paddingHorizontal: theme.spacing.lg,
                      paddingVertical: theme.spacing.lg,
                      opacity: pressed ? 0.6 : 1,
                    })}
                  >
                    <Ionicons
                      name="list-outline"
                      size={iconSize.lg}
                      color={selected ? theme.color.brand : theme.color.textMuted}
                    />
                    <Text variant="subheading" style={{ flex: 1 }}>
                      {label}
                    </Text>
                    {selected ? (
                      <Ionicons name="checkmark" size={iconSize.lg} color={theme.color.brand} />
                    ) : null}
                  </Pressable>
                </View>
              );
            })}
          </Card>
        </View>

        <Text variant="micro" tone="faint" align="center">
          {t.recent.watchHint}
        </Text>
      </ScrollView>
    </Screen>
  );
}
