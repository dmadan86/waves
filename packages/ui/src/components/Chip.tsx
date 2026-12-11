import { useRef, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';

import { AnimatedPressable, usePressScale } from '../pressFeedback';
import { useTheme } from '../theme';
import { useSingleAction } from '../useSingleAction';
import { Text } from './Text';

export interface ChipProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  /** Receives the resolved colour so the icon matches the selected state. */
  icon?: (color: string) => ReactNode;
  /**
   * The fill a selected chip wears: a black `ink` pill by default, or `brand`
   * green where a chip strip is meant to read as a brand accent.
   */
  variant?: 'brand' | 'ink';
  /**
   * Lets the chip answer every tap. A chip that picks a value is repeatable —
   * choosing, unchoosing and choosing again is three real choices. A chip that
   * opens something (a "see all" pill) leaves this off.
   */
  repeatable?: boolean;
  /** On a white card the unselected chip wears the muted fill so it still reads as a chip. */
  onCard?: boolean;
}

export function Chip({
  label,
  selected = false,
  onPress,
  icon,
  variant = 'ink',
  repeatable = false,
  onCard = false,
}: ChipProps) {
  const theme = useTheme();
  const press = useSingleAction(onPress, { repeatable });
  const { scaleStyle, handlers } = usePressScale();
  const selectedFill = variant === 'ink' ? theme.color.selectedFill : theme.color.brand;
  const selectedInk = variant === 'ink' ? theme.color.onSelectedFill : theme.color.onBrand;
  const color = selected ? selectedInk : theme.color.textMuted;
  return (
    <AnimatedPressable
      {...handlers}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      onPress={press}
      // 32–36pt tall chip + 6pt each side = the 44pt minimum target (WCAG 2.5.8).
      hitSlop={{ top: 6, bottom: 6 }}
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.spacing.xs,
          paddingHorizontal: theme.spacing.lg,
          minHeight: theme.scenic ? 36 : 32,
          borderRadius: theme.scenic ? theme.radius.pill : theme.radius.sm,
          backgroundColor: selected
            ? selectedFill
            : onCard
              ? theme.color.surfaceMuted
              : theme.color.surface,
        },
        scaleStyle,
      ]}
    >
      {icon ? icon(color) : null}
      <Text variant="caption" style={{ color }}>
        {label}
      </Text>
    </AnimatedPressable>
  );
}

export function ChipRow<T extends string>({
  options,
  value,
  onChange,
  variant = 'ink',
  wrap = false,
  onCard = false,
}: {
  options: readonly { value: T; label: string; icon?: (color: string) => ReactNode }[];
  value: T;
  onChange: (value: T) => void;
  /** The fill selected chips wear — forwarded to every chip in the row. */
  variant?: 'brand' | 'ink';
  /** Wrap onto more lines instead of scrolling sideways, so no chip is cut off. */
  wrap?: boolean;
  /** Chips sit on a white card: unselected ones take the muted fill. */
  onCard?: boolean;
}) {
  const theme = useTheme();
  const scroller = useRef<ScrollView>(null);
  const chips = options.map((option) => (
    <View
      key={option.value}
      // The chosen chip may sit past the edge of a one-line row; bring it in.
      onLayout={
        !wrap && option.value === value
          ? (event) => {
              const x = event.nativeEvent.layout.x;
              if (x > 0) scroller.current?.scrollTo({ x: Math.max(0, x - 48), animated: false });
            }
          : undefined
      }
    >
      <Chip
        label={option.label}
        icon={option.icon}
        selected={option.value === value}
        onPress={() => onChange(option.value)}
        variant={variant}
        onCard={onCard}
        repeatable
      />
    </View>
  ));
  if (wrap) {
    return (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }}>{chips}</View>
    );
  }
  return (
    <ScrollView
      ref={scroller}
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: theme.spacing.sm, paddingRight: theme.spacing.xl }}
    >
      {chips}
    </ScrollView>
  );
}

/** Small status pill — "pending", "settled", "you owe". */
export function Badge({
  label,
  tone = 'neutral',
  icon,
}: {
  label: string;
  tone?: 'neutral' | 'positive' | 'negative' | 'owe' | 'brand';
  /** A small glyph before the label; receives the tone colour. */
  icon?: (color: string) => ReactNode;
}) {
  const theme = useTheme();
  const background =
    tone === 'positive'
      ? theme.color.positiveSoft
      : tone === 'owe'
        ? theme.color.oweSoft
        : tone === 'negative'
          ? theme.color.negativeSoft
          : tone === 'brand'
            ? theme.color.brandSoft
            : theme.color.surfaceMuted;
  const color =
    tone === 'positive'
      ? theme.color.positive
      : tone === 'owe'
        ? theme.color.oweText
        : tone === 'negative'
          ? theme.color.negative
          : tone === 'brand'
            ? theme.color.brand
            : theme.color.textMuted;

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: theme.spacing.md,
        paddingVertical: theme.scenic ? 4 : 2,
        borderRadius: theme.scenic ? theme.radius.pill : 6,
        backgroundColor: background,
        flexShrink: 1,
      }}
    >
      {icon?.(color)}
      <Text variant="micro" numberOfLines={1} style={{ color, flexShrink: 1 }}>
        {label}
      </Text>
    </View>
  );
}
