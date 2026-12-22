/** The idle page: manta, question, three examples, the privacy line, the big mic and a type field. */

import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';

import { iconSize, Text, useTheme } from '@waves/ui';

import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WavesCompanion } from '@/components/companion/WavesCompanion';
import { ListCard, ListItem } from '@/components/standard';
import { useStrings } from '@/i18n';

import { RoundMic, TypeField } from './EntryParts';

const ICONS = ['restaurant-outline', 'cafe-outline', 'cash-outline'] as const;

export function EntryIdle({
  typed,
  onType,
  onSubmit,
  onExample,
  onMicIn,
  onMicOut,
  quiet,
}: {
  typed: string;
  onType: (text: string) => void;
  onSubmit: (text: string) => void;
  onExample: (text: string) => void;
  onMicIn: () => void;
  onMicOut: () => void;
  /** The listening page is drawn over this one: keep a single manta alive. */
  quiet?: boolean;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { t } = useStrings();
  const s = t.voiceEntry;
  return (
    <View
      style={{
        flex: 1,
        paddingHorizontal: theme.spacing.lg,
        gap: theme.spacing.md,
        paddingBottom: insets.bottom + theme.spacing.sm,
      }}
    >
      <View style={{ alignItems: 'center', gap: theme.spacing.xs, paddingTop: theme.spacing.md }}>
        {quiet ? <View style={{ height: 88 }} /> : <WavesCompanion mood="idle" size={88} />}
        <Text variant="title" align="center">
          {s.idleTitle}
        </Text>
        <Text variant="caption" tone="muted" align="center">
          {s.idleSub}
        </Text>
      </View>
      <View style={{ gap: theme.spacing.xs }}>
        <Text variant="caption" tone="muted">
          {s.tryExample}
        </Text>
        <ListCard>
          {s.examples.map((example, index) => (
            <ListItem
              key={example}
              testID={`entry-example-${index}`}
              leading={
                <Ionicons name={ICONS[index]} size={iconSize.md} color={theme.color.textMuted} />
              }
              title={example}
              trailing={
                <Ionicons
                  name="arrow-up-outline"
                  style={{ transform: [{ rotate: '45deg' }] }}
                  size={iconSize.sm}
                  color={theme.color.textFaint}
                />
              }
              divider={index < s.examples.length - 1}
              onPress={() => onExample(example)}
            />
          ))}
        </ListCard>
      </View>
      <View
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}
      >
        <Ionicons name="lock-closed-outline" size={iconSize.sm} color={theme.color.textMuted} />
        <Text variant="micro" tone="muted">
          {s.privacy}
        </Text>
      </View>
      <View style={{ flex: 1, minHeight: theme.spacing.md }} />
      <View style={{ alignItems: 'center', gap: theme.spacing.xs }}>
        <RoundMic
          testID="entry-mic"
          icon="mic"
          label={s.speak}
          onPressIn={onMicIn}
          onPressOut={onMicOut}
        />
        <Text variant="caption">{s.speak}</Text>
      </View>
      <TypeField
        value={typed}
        onChangeText={onType}
        onSubmit={onSubmit}
        placeholder={s.typePlaceholder}
      />
    </View>
  );
}
