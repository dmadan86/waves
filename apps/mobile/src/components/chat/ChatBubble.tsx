/**
 * The person's own line in a chat (Ask Waves' question, what the voice screen
 * heard): a brand bubble at the end side with its time under it. With `onEdit`
 * the bubble is a button that hands the words back to be corrected, and a small
 * pencil inside it says so. No words, no bubble.
 *
 * Theme tokens and `start`/`end` layout only, so dark mode and RTL need no
 * special case.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View, type ViewStyle } from 'react-native';

import { iconSize, Row, Text, useTheme } from '@waves/ui';

type Theme = ReturnType<typeof useTheme>;

/** The bubble itself: brand fill, the corner nearest the time squared off. */
export function chatBubbleStyle(theme: Theme): ViewStyle {
  return {
    alignSelf: 'flex-end',
    maxWidth: '85%',
    backgroundColor: theme.color.brand,
    borderRadius: theme.radius.lg,
    borderBottomEndRadius: theme.radius.sm,
    paddingVertical: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
  };
}

export function ChatBubble({
  text,
  time,
  onEdit,
  editLabel,
}: {
  text: string;
  /** Already formatted for the reader's locale; nothing is drawn without it. */
  time?: string;
  /** Tap the bubble to correct the words. */
  onEdit?: () => void;
  /** Read before the words when the bubble can be edited ("Edit text: …"). */
  editLabel?: string;
}) {
  const theme = useTheme();
  const shown = text.trim();
  if (!shown) return null;
  const words = <Text style={{ flexShrink: 1, color: theme.color.onBrand }}>{shown}</Text>;
  return (
    <View style={{ gap: 2, paddingTop: theme.spacing.md, alignItems: 'flex-end' }}>
      {onEdit ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={editLabel ? `${editLabel}: ${shown}` : shown}
          onPress={onEdit}
          style={({ pressed }) => ({ ...chatBubbleStyle(theme), opacity: pressed ? 0.8 : 1 })}
        >
          <Row style={{ alignItems: 'center', gap: theme.spacing.sm }}>
            {words}
            <Ionicons name="create-outline" size={iconSize.sm} color={theme.color.onBrand} />
          </Row>
        </Pressable>
      ) : (
        <View style={chatBubbleStyle(theme)}>{words}</View>
      )}
      {time ? (
        <Text variant="micro" tone="muted">
          {time}
        </Text>
      ) : null}
    </View>
  );
}
