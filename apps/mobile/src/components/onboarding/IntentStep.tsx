/** "What brings you to Waves?": pick one or more; the first pick leads the story that follows. */

import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, directionalIcon, iconSize, Text, useTheme, type TintName } from '@waves/ui';

import { useStrings } from '@/i18n';
import { INTENTS, type Intent } from '@/lib/onboardingStory';

const TILES: Record<Intent, { icon: keyof typeof Ionicons.glyphMap; tint: TintName }> = {
  trip: { icon: 'airplane-outline', tint: 'sky' },
  flat: { icon: 'home-outline', tint: 'peach' },
  family: { icon: 'people-outline', tint: 'mint' },
  work: { icon: 'receipt-outline', tint: 'coral' },
  own: { icon: 'wallet-outline', tint: 'lilac' },
};

export function IntentStep({
  picked,
  onToggle,
  onContinue,
  onDemo,
  onBack,
}: {
  picked: readonly Intent[];
  onToggle: (key: Intent) => void;
  onContinue: () => void;
  onDemo: () => void;
  onBack: () => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const s = t.firstRun;
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: theme.color.bg,
        paddingTop: insets.top + 12,
        paddingBottom: insets.bottom + 12,
        paddingHorizontal: 20,
      }}
    >
      <View
        style={{
          height: 44,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <Pressable
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel={t.common.back}
          hitSlop={8}
        >
          <Ionicons
            name={directionalIcon('chevron-back')}
            size={iconSize.xl}
            color={theme.color.text}
          />
        </Pressable>
        <Pressable onPress={onDemo} accessibilityRole="button" hitSlop={8}>
          <Text variant="subheading">{s.skip}</Text>
        </Pressable>
      </View>
      <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
        <Text variant="caption" tone="brand" style={{ marginTop: 12 }}>
          {s.intentEyebrow}
        </Text>
        <Text variant="display" accessibilityRole="header" style={{ marginTop: 6 }}>
          {s.intentTitle}
        </Text>
        <Text variant="body" tone="muted" style={{ marginTop: 6 }}>
          {s.intentHint}
        </Text>
        <View style={{ marginTop: 16, gap: 8 }}>
          {INTENTS.map((key) => {
            const on = picked.includes(key);
            const tint = theme.tint[TILES[key].tint];
            return (
              <Pressable
                key={key}
                onPress={() => onToggle(key)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={s.intents[key]}
                style={{
                  minHeight: 60,
                  paddingHorizontal: 14,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  borderRadius: theme.radius.xxl,
                  borderWidth: on ? 2 : 1,
                  borderColor: on ? theme.color.brand : theme.color.border,
                  backgroundColor: on ? theme.color.brandSoft : theme.color.surface,
                }}
              >
                <View
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 20,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: tint.bg,
                  }}
                >
                  <Ionicons name={TILES[key].icon} size={iconSize.lg} color={tint.ink} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text variant="subheading">{s.intents[key]}</Text>
                  <Text variant="caption" tone="muted">
                    {s.intentSub[key]}
                  </Text>
                </View>
                <View
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 12,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderWidth: on ? 0 : 1.5,
                    borderColor: theme.color.border,
                    backgroundColor: on ? theme.color.brand : 'transparent',
                  }}
                >
                  {on ? (
                    <Ionicons name="checkmark" size={iconSize.sm} color={theme.color.onBrand} />
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
      <Button
        label={s.continue}
        variant="brand"
        size="lg"
        fullWidth
        disabled={picked.length === 0}
        onPress={onContinue}
        style={{ marginTop: 12 }}
      />
      <Pressable
        onPress={onDemo}
        accessibilityRole="button"
        style={{ height: 44, alignItems: 'center', justifyContent: 'center' }}
      >
        <Text variant="subheading" tone="brand">
          {s.demoGroup}
        </Text>
      </Pressable>
    </View>
  );
}
