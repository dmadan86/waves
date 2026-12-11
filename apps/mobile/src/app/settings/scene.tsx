/**
 * The scene behind the Home and Personal heroes, and the switch for it.
 *
 * "Automatic" first, the default — the scene follows the time of day — then the
 * six scenes with a thumbnail each, the same shape as the theme and language
 * pickers: an override the app remembers on top of a rule it otherwise follows.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { Image, ScrollView, View } from 'react-native';

import { Card, iconSize, ListRow, Screen, Text, useTabBarClearance, useTheme } from '@waves/ui';

import { withScenic } from '@/components/ScenicScope';
import { HOME_HERO_PHOTOS } from '@/components/home/HomeHeroBackground';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { PlainHeader } from '@/components/standard/PlainHeader';
import { useStrings } from '@/i18n';
import { useHeroScenePreference } from '@/lib/heroScenePreference';
import { HOME_HEROES, type HomeHero } from '@/lib/homeHeroPure';

function SceneSettingsScreen() {
  const theme = useTheme();
  const clearance = useTabBarClearance();
  const { t } = useStrings();
  const { preference, setPreference } = useHeroScenePreference();
  const [collapseRef, collapse] = useCollapsingTitle();

  const rows: {
    key: string;
    title: string;
    subtitle: string;
    value: HomeHero | null;
  }[] = [
    { key: 'auto', title: t.heroScene.auto, subtitle: t.heroScene.autoHint, value: null },
    ...HOME_HEROES.map((scene) => ({
      key: scene,
      title: t.heroScene.names[scene],
      subtitle: t.heroScene.hints[scene],
      value: scene,
    })),
  ];

  return (
    <Screen edges={[]}>
      <PlainHeader title={t.heroScene.title} collapse={collapse} />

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
        <LargeTitle collapse={collapse} title={t.heroScene.title} />
        <Card padded={false} style={{ paddingHorizontal: theme.spacing.lg }}>
          {rows.map((row, index) => {
            const chosen = preference === row.value;
            return (
              <View key={row.key}>
                <ListRow
                  title={row.title}
                  subtitle={row.subtitle}
                  onPress={() => setPreference(row.value)}
                  // A picker row, not a door: choosing is idempotent and every
                  // tap should land.
                  repeatable
                  accessibilityLabel={row.title}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: chosen, selected: chosen }}
                  leading={
                    row.value ? (
                      <Image
                        source={HOME_HERO_PHOTOS[row.value]}
                        resizeMode="cover"
                        accessibilityElementsHidden
                        style={{ width: 56, height: 40, borderRadius: theme.radius.sm }}
                      />
                    ) : (
                      <View
                        style={{
                          width: 56,
                          height: 40,
                          borderRadius: theme.radius.sm,
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: theme.color.brandSoft,
                        }}
                      >
                        <Ionicons
                          name="time-outline"
                          size={iconSize.lg}
                          color={theme.color.brand}
                        />
                      </View>
                    )
                  }
                  trailing={
                    chosen ? (
                      <Ionicons name="checkmark" size={iconSize.lg} color={theme.color.brand} />
                    ) : null
                  }
                />
                {index < rows.length - 1 ? (
                  <View style={{ height: 1, backgroundColor: theme.color.border }} />
                ) : null}
              </View>
            );
          })}
        </Card>

        <Text variant="micro" tone="muted" align="center">
          {t.heroScene.footnote}
        </Text>
      </ScrollView>
    </Screen>
  );
}

export default withScenic(SceneSettingsScreen);
