import type { ReactNode } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  Pressable,
  View,
  type AccessibilityRole,
  type AccessibilityState,
  type GestureResponderEvent,
  type ViewStyle,
} from 'react-native';
import {
  AnimatedPressable,
  directionalIcon,
  iconSize,
  Row,
  Text,
  usePressScale,
  usePressWash,
  useTheme,
  type TextTone,
} from '@waves/ui';

/** Leading tile / avatar size of every list row. Build avatars and icon tiles at this size. */
export const LIST_TILE = 44;

/** Rows grouped in one white rounded card: hairline dividers, no per-row borders or shadows. */
export function ListCard({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const theme = useTheme();
  return (
    <View
      style={[
        {
          borderRadius: theme.radius.lg,
          borderWidth: 1,
          borderColor: theme.color.border,
          backgroundColor: theme.color.surface,
          overflow: 'hidden',
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** The one small pill action at the end of a row ("Remind", "Pay"). */
export function ListPill({
  label,
  accessibilityLabel,
  onPress,
  disabled,
  filled = false,
}: {
  label: string;
  accessibilityLabel?: string;
  onPress: () => void;
  disabled?: boolean;
  filled?: boolean;
}) {
  const theme = useTheme();
  const { scaleStyle, handlers } = usePressScale();
  return (
    <AnimatedPressable
      {...handlers}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      style={[
        {
          paddingHorizontal: theme.spacing.md,
          minHeight: 32,
          borderRadius: theme.radius.pill,
          justifyContent: 'center',
          backgroundColor: filled ? theme.color.brand : theme.color.brandSoft,
          opacity: disabled ? 0.6 : 1,
        },
        scaleStyle,
      ]}
    >
      <Text
        variant="caption"
        style={{ fontWeight: '700', color: filled ? theme.color.onBrand : theme.color.brand }}
      >
        {label}
      </Text>
    </AnimatedPressable>
  );
}

/**
 * The one list row (the Home dashboard row): a 44dp leading tile or avatar, a semibold title
 * with an optional muted sub-line, then at the end ONE of: an amount with a small caption
 * under it, a pill action, a control (a menu button), or a chevron. Put rows in a `ListCard`;
 * pass `divider` on every row but the first. Extend this component, never the screen.
 */
export function ListItem({
  leading,
  title,
  richTitle,
  titleLines = 1,
  titleColor,
  titleAccessory,
  subtitle,
  amount,
  amountTone,
  amountColor,
  caption,
  captionTone = 'muted',
  captionColor,
  trailing,
  stackTrailing = false,
  chevron = false,
  onPress,
  onLongPress,
  divider = false,
  position,
  strong = false,
  tint = false,
  accessibilityLabel,
  accessibilityHint,
  disabled = false,
  accessibilityRole,
  accessibilityState,
  testID,
}: {
  leading?: ReactNode;
  title: string;
  /**
   * Drawn in place of `title` when the title needs more than one colour (the
   * Activity feed's coloured verb). `title` is still what a screen reader says.
   */
  richTitle?: ReactNode;
  /** Lines the title may wrap to (a long question); defaults to one. */
  titleLines?: number;
  /** An exact colour for the title (a paused row, muted). */
  titleColor?: string;
  /** Sits beside the title (a small tag). */
  titleAccessory?: ReactNode;
  /** A string, or a node for a richer line (a type tag then text). */
  subtitle?: ReactNode;
  /** A string, or a node (a skeleton while it loads). */
  amount?: ReactNode;
  amountTone?: TextTone;
  /** An exact colour for the amount (income green), over its tone. */
  amountColor?: string;
  /** The small line under the amount ("in 4 days"). */
  caption?: ReactNode;
  captionTone?: TextTone;
  /** An exact colour for the caption (a due-date warning), over its tone. */
  captionColor?: string;
  /** A pill or menu button at the end. Sits beside the pressable text, not inside it. */
  trailing?: ReactNode;
  /** Put `trailing` on its own line under the text (a long name or amount with two actions). */
  stackTrailing?: boolean;
  chevron?: boolean;
  onPress?: () => void;
  /** Press and hold: a row's own menu (duplicate, delete) or a selection. Always a second way in, never the only one. */
  onLongPress?: (event: GestureResponderEvent) => void;
  /** A hairline above the row: every row but the first of a card. */
  divider?: boolean;
  /**
   * For a flat list (FlashList) where rows cannot sit inside a `ListCard`: the row draws its own
   * slice of the card, so consecutive rows read as one. Leave unset inside a `ListCard`.
   */
  position?: 'first' | 'middle' | 'last' | 'only';
  /** Heavier title, for unread. */
  strong?: boolean;
  /** A soft brand wash behind the row (the payer, the chosen one). */
  tint?: boolean;
  accessibilityLabel?: string;
  /** What a tap opens, spoken after the label. */
  accessibilityHint?: string;
  /** Announced and treated as disabled by the native Pressable. */
  disabled?: boolean;
  /** Overrides the default 'button' (a selectable row is a 'checkbox'). */
  accessibilityRole?: AccessibilityRole;
  accessibilityState?: AccessibilityState;
  testID?: string;
}) {
  const theme = useTheme();
  const { wash, handlers } = usePressWash();
  const frame: ViewStyle = {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    paddingHorizontal: theme.spacing.sm,
    borderTopWidth: divider ? 1 : 0,
    borderTopColor: theme.color.border,
    ...(tint ? { backgroundColor: theme.color.brandSoft } : null),
    ...(position
      ? {
          backgroundColor: theme.color.surface,
          borderColor: theme.color.border,
          borderStartWidth: 1,
          borderEndWidth: 1,
          borderTopWidth: 1,
          borderBottomWidth: position === 'last' || position === 'only' ? 1 : 0,
          ...(position === 'first' || position === 'only'
            ? { borderTopStartRadius: theme.radius.lg, borderTopEndRadius: theme.radius.lg }
            : null),
          ...(position === 'last' || position === 'only'
            ? { borderBottomStartRadius: theme.radius.lg, borderBottomEndRadius: theme.radius.lg }
            : null),
        }
      : null),
  };
  // A screen reader gets the whole row, not just the title: subtitle, amount and caption
  // are read too when they are plain strings (a node must come with its own label).
  const spoken =
    accessibilityLabel ??
    [title, subtitle, amount, caption]
      .filter((x): x is string => typeof x === 'string' && !!x)
      .join(', ');
  const chevronNode = chevron ? (
    <Ionicons
      name={directionalIcon('chevron-forward')}
      size={iconSize.sm}
      color={theme.color.textMuted}
    />
  ) : null;
  const titleText = (
    <Text
      variant="body"
      numberOfLines={titleLines}
      style={{
        flexShrink: 1,
        fontWeight: strong ? '800' : '600',
        ...(titleColor ? { color: titleColor } : null),
      }}
    >
      {richTitle ?? title}
    </Text>
  );
  // The wrapping row is only for a tag beside the title; most rows have none.
  const titleNode = titleAccessory ? (
    <Row style={{ alignItems: 'center', gap: theme.spacing.xs }}>
      {titleText}
      {titleAccessory}
    </Row>
  ) : (
    titleText
  );
  const body = (
    <>
      {leading}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        {titleNode}
        {typeof subtitle === 'string' ? (
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {subtitle}
          </Text>
        ) : (
          subtitle
        )}
      </View>
      {amount !== undefined || caption ? (
        <View style={{ alignItems: 'flex-end', gap: 2, flexShrink: 1, maxWidth: '50%' }}>
          {typeof amount === 'string' ? (
            <Text
              numberOfLines={1}
              tone={amountTone}
              style={{ fontWeight: '700', ...(amountColor ? { color: amountColor } : null) }}
            >
              {amount}
            </Text>
          ) : (
            amount
          )}
          {typeof caption === 'string' ? (
            <Text
              variant="micro"
              tone={captionTone}
              numberOfLines={1}
              style={captionColor ? { color: captionColor, fontWeight: '600' } : undefined}
            >
              {caption}
            </Text>
          ) : (
            caption
          )}
        </View>
      ) : null}
    </>
  );
  if (trailing) {
    return (
      <View
        style={stackTrailing ? { ...frame, flexDirection: 'column', alignItems: 'stretch' } : frame}
        testID={testID}
      >
        <Pressable
          accessibilityRole={onPress ? (accessibilityRole ?? 'button') : undefined}
          accessibilityState={accessibilityState}
          accessibilityLabel={spoken}
          accessibilityHint={accessibilityHint}
          disabled={!onPress || disabled}
          onPress={onPress}
          onLongPress={onLongPress}
          {...handlers}
          style={{
            flex: 1,
            minWidth: 0,
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.spacing.md,
          }}
        >
          {wash}
          {body}
        </Pressable>
        {stackTrailing ? (
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'flex-end',
              alignItems: 'center',
              gap: theme.spacing.xs,
            }}
          >
            {trailing}
          </View>
        ) : (
          trailing
        )}
        {chevronNode ? (
          <Pressable
            accessible={false}
            importantForAccessibility="no"
            disabled={!onPress || disabled}
            onPress={onPress}
            hitSlop={8}
          >
            {chevronNode}
          </Pressable>
        ) : null}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole={onPress ? (accessibilityRole ?? 'button') : undefined}
      accessibilityState={accessibilityState}
      accessibilityLabel={spoken}
      accessibilityHint={accessibilityHint}
      disabled={!onPress || disabled}
      testID={testID}
      onPress={onPress}
      onLongPress={onLongPress}
      {...handlers}
      style={frame}
    >
      {wash}
      {body}
      {chevronNode}
    </Pressable>
  );
}
