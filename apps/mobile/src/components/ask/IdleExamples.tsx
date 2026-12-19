/** The idle page of both voice screens: emblem, headline, subtitle, three examples and the big mic. */

import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { iconSize, Text, useTheme } from '@waves/ui';

import { ListCard, ListItem } from '@/components/standard';
import { useStrings } from '@/i18n';

const ICONS = ['cafe-outline', 'people-outline', 'help-circle-outline'] as const;

export function IdleExamples({
  title,
  subtitle,
  examples,
  onSpeak,
  onExample,
}: {
  title: string;
  subtitle: string;
  examples: readonly string[];
  onSpeak: () => void;
  onExample: (text: string) => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const w = t.askWaves;
  return (
    <View style={{ alignItems: 'center', gap: theme.spacing.md, paddingTop: theme.spacing.xl }}>
      <View
        style={{
          width: 64,
          height: 64,
          borderRadius: 32,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.color.brandSoft,
        }}
      >
        <Ionicons name="water" size={iconSize.xl} color={theme.color.brand} />
      </View>
      <Text variant="heading" align="center">
        {title}
      </Text>
      <Text tone="muted" align="center">
        {subtitle}
      </Text>
      <View style={{ alignSelf: 'stretch', gap: theme.spacing.xs, marginTop: theme.spacing.sm }}>
        <Text variant="caption" tone="muted">
          {w.tryExample}
        </Text>
        <ListCard>
          {examples.map((example, index) => (
            <ListItem
              key={example}
              leading={
                <Ionicons
                  name={ICONS[index] ?? 'cafe-outline'}
                  size={iconSize.md}
                  color={theme.color.textMuted}
                />
              }
              title={example}
              trailing={
                <Ionicons
                  name="arrow-up-outline"
                  size={iconSize.sm}
                  color={theme.color.textFaint}
                />
              }
              divider={index < examples.length - 1}
              onPress={() => onExample(example)}
            />
          ))}
        </ListCard>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={w.speakCta}
        onPress={onSpeak}
        style={{
          width: 64,
          height: 64,
          borderRadius: 32,
          marginTop: theme.spacing.md,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.color.brand,
        }}
      >
        <Ionicons name="mic" size={iconSize.xl} color={theme.color.onBrand} />
      </Pressable>
      <Text variant="caption" tone="muted">
        {w.speakCta}
      </Text>
    </View>
  );
}
