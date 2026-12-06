import type { ReactNode } from 'react';
import { Pressable, View, type AccessibilityRole, type AccessibilityState } from 'react-native';

import { usePressWash } from '../pressFeedback';
import { useTheme } from '../theme';
import { useSingleAction } from '../useSingleAction';
import { Text } from './Text';

export interface ListRowProps {
  title: string;
  subtitle?: string;
  /** Lines the title and subtitle may each take before truncating (default 1). */
  lines?: number;
  /** Shrink the title's type slightly rather than truncate it on a narrow phone. */
  fit?: boolean;
  /**
   * What the subtitle line draws, when it needs more than plain text — nested
   * `Text` spans in their own colours. `subtitle` is still what is spoken.
   */
  subtitleContent?: ReactNode;
  leading?: ReactNode;
  trailing?: ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
  /** The row's a11y role — defaults to "button"; pass "radio" in a picker. */
  accessibilityRole?: AccessibilityRole;
  /** The row's a11y state — e.g. `{ selected }` for a chosen radio row. */
  accessibilityState?: AccessibilityState;
  /**
   * Colours the title with the negative tone, for rows that end something —
   * signing out, erasing an account. Only the title: a red subtitle would make
   * the row shout twice and the explanation harder to read.
   */
  destructive?: boolean;
  /**
   * Lets the row answer every tap. For a row that toggles rather than opens —
   * a member in a multi-select, a filter — where tapping twice quickly is two
   * real choices. A row that navigates must leave this off.
   */
  repeatable?: boolean;
  /**
   * A quieter title: body size at semibold instead of the bold subheading. For
   * a list of people under a heading that already says what they are, where a
   * column of big bold names outshouts the amounts beside them.
   */
  quiet?: boolean;
}

export function ListRow({
  title,
  subtitle,
  subtitleContent,
  leading,
  trailing,
  onPress,
  accessibilityLabel,
  accessibilityRole = 'button',
  accessibilityState,
  destructive = false,
  repeatable = false,
  quiet = false,
  lines = 1,
  fit = false,
}: ListRowProps) {
  const theme = useTheme();
  const press = useSingleAction(onPress, { repeatable });
  const { wash, handlers } = usePressWash();
  const content = (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.md,
        // WhatsApp-density list rows across the app: a tight vertical rhythm
        // (the leading avatar/badge sets the height), one shared value so every
        // list reads the same. `minHeight` floors a leading-less, single-line
        // row at the 44pt touch target — a tall avatar row already clears it, so
        // this only lifts the short ones the tight padding would leave too small.
        paddingVertical: theme.spacing.sm,
        minHeight: 44,
      }}
    >
      {leading}
      <View style={{ flex: 1 }}>
        <Text
          variant={quiet ? 'body' : 'subheading'}
          tone={destructive ? 'negative' : undefined}
          numberOfLines={lines}
          adjustsFontSizeToFit={fit}
          minimumFontScale={fit ? 0.8 : undefined}
          style={quiet ? { fontWeight: '600' } : undefined}
        >
          {title}
        </Text>
        {subtitleContent || subtitle ? (
          <Text variant="caption" tone="muted" numberOfLines={lines}>
            {subtitleContent ?? subtitle}
          </Text>
        ) : null}
      </View>
      {trailing}
    </View>
  );

  if (!onPress) return content;

  return (
    <Pressable
      accessibilityRole={accessibilityRole}
      accessibilityState={accessibilityState}
      accessibilityLabel={accessibilityLabel ?? `${title}${subtitle ? `, ${subtitle}` : ''}`}
      onPress={press}
      {...handlers}
    >
      {wash}
      {content}
    </Pressable>
  );
}

export function EmptyState({
  title,
  body,
  action,
  icon,
}: {
  title: string;
  /** The line under the title. Omit for a title-only empty state. */
  body?: string;
  action?: ReactNode;
  /**
   * A glyph above the words, in a soft brand-tinted square. An empty screen is
   * mostly air, and a page of two grey sentences in the middle of it reads as a
   * screen that failed rather than one with nothing in it yet. The mark is
   * decoration in the exact sense that matters here: it says "this is a state,
   * not an error" before the sentence is read. Optional, because a short-lived
   * empty inside a list (a filtered tab) does not want the ceremony.
   */
  icon?: ReactNode;
}) {
  const theme = useTheme();
  return (
    <View
      style={{ alignItems: 'center', paddingVertical: theme.spacing.xxxl, gap: theme.spacing.sm }}
    >
      {icon ? (
        <View
          style={{
            width: 56,
            height: 56,
            borderRadius: theme.radius.lg,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.color.brandSoft,
            marginBottom: theme.spacing.sm,
          }}
        >
          {icon}
        </View>
      ) : null}
      <Text variant="heading" align="center">
        {title}
      </Text>
      {body ? (
        <Text variant="caption" tone="muted" align="center">
          {body}
        </Text>
      ) : null}
      {action ? <View style={{ marginTop: theme.spacing.md }}>{action}</View> : null}
    </View>
  );
}
