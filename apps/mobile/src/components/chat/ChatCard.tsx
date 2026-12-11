/**
 * Waves' side of a chat (an Ask Waves answer, the voice screen's reply): a
 * surface card at the start side, its first corner squared off towards the
 * question, with an optional small label row on top (the sparkles "AI" of a
 * model answer, the warning of a question that needs an answer). Plus the plain
 * icon action a chat header carries at its end.
 *
 * Theme tokens and `start`/`end` layout only, so dark mode and RTL need no
 * special case.
 */

import type { ReactNode } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View, type AccessibilityRole, type ViewStyle } from 'react-native';

import { iconSize, Row, Text, useTheme } from '@waves/ui';

type Theme = ReturnType<typeof useTheme>;

/** The card's own box, for a card that needs its own wrapper (a Pressable). */
export function chatCardStyle(theme: Theme): ViewStyle {
  return {
    alignSelf: 'stretch',
    gap: theme.spacing.md,
    padding: theme.spacing.md,
    backgroundColor: theme.color.surface,
    borderColor: theme.color.border,
    borderWidth: theme.scheme === 'dark' ? 0 : 1,
    borderRadius: theme.radius.lg,
    borderTopStartRadius: theme.radius.sm,
  };
}

export type ChatCardTone = 'brand' | 'warning';

export interface ChatCardLabelSpec {
  icon: keyof typeof Ionicons.glyphMap;
  text: string;
  tone?: ChatCardTone;
}

/** The small label row on top of a card: an icon and a micro caption. */
export function ChatCardLabel({ icon, text, tone = 'brand' }: ChatCardLabelSpec) {
  const theme = useTheme();
  const warning = tone === 'warning';
  return (
    <Row style={{ alignItems: 'center', gap: theme.spacing.xs }}>
      <Ionicons
        name={icon}
        size={iconSize.sm}
        color={warning ? theme.color.warning : theme.color.brand}
      />
      <Text
        variant="micro"
        style={warning ? { fontWeight: '700' } : { color: theme.color.brand }}
        tone={warning ? 'muted' : undefined}
      >
        {text}
      </Text>
    </Row>
  );
}

export function ChatCard({
  children,
  label,
  accessibilityRole,
  style,
}: {
  children: ReactNode;
  /** The label row on top; none on an ordinary answer. */
  label?: ChatCardLabelSpec;
  /** `alert` for a card that holds the step up until it is answered. */
  accessibilityRole?: AccessibilityRole;
  style?: ViewStyle;
}) {
  const theme = useTheme();
  return (
    <View
      style={style ? [chatCardStyle(theme), style] : chatCardStyle(theme)}
      accessibilityRole={accessibilityRole}
      accessibilityLiveRegion="polite"
    >
      {label ? <ChatCardLabel {...label} /> : null}
      {children}
    </View>
  );
}

/** A plain icon action in a chat header's end slot (Ask's New chat, the voice keypad). */
export function ChatHeaderAction({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={12}
      onPress={onPress}
      style={{ padding: theme.spacing.xs }}
    >
      <Ionicons name={icon} size={iconSize.md} color={theme.color.text} />
    </Pressable>
  );
}
