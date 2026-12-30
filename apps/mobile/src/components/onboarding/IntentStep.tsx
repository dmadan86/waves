/** "What brings you to Waves?": pick one or more; the first pick leads the story that follows. */

import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Purpose } from '@waves/core';
import { Button, directionalIcon, iconSize, Text, useTheme } from '@waves/ui';

import { PurposeTiles } from '@/components/onboarding/PurposeTiles';
import { useStrings } from '@/i18n';

export function IntentStep({
  picked,
  onToggle,
  onContinue,
  onDemo,
  onBack,
}: {
  picked: readonly Purpose[];
  onToggle: (key: Purpose) => void;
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
        <View style={{ marginTop: 16 }}>
          <PurposeTiles picked={picked} onToggle={onToggle} />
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
