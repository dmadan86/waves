/**
 * The few building blocks the calm assistant-style screens share (Today, Ask Waves, Group
 * expenses): the accent, the serif headline, chips, capsule buttons and the user bubble.
 *
 * Everything else comes from the standard components and theme tokens. Sizes are the compact
 * ones from the design standard: controls 32-36dp, chips 28dp, so a row of chips fits 360dp.
 * The accent is the mockups' blue; in dark mode the theme's own brand takes over.
 */

import { useFonts } from 'expo-font';
import {
  Pressable,
  Text as RNText,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { Row, Text, useTheme } from '@waves/ui';

const CALM_ACCENT = '#1E6BDB';

/** The calm screens' accent: the mockups' blue in light mode, the theme brand in dark. */
export function useCalmAccent(): string {
  const theme = useTheme();
  return theme.scheme === 'dark' ? theme.color.brand : CALM_ACCENT;
}

const SERIF_FAMILY = 'InstrumentSerif';

/**
 * Instrument Serif for the big headline and figure, loaded at run time with expo-font (no
 * native rebuild). Until it has loaded, or if it fails, the system face at bold weight stands in.
 */
export function SerifText({
  size,
  children,
  style,
  ...rest
}: {
  size: number;
  children: React.ReactNode;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  adjustsFontSizeToFit?: boolean;
  accessibilityRole?: 'header';
}) {
  const theme = useTheme();
  const [loaded] = useFonts({
    [SERIF_FAMILY]: require('../../../assets/fonts/InstrumentSerif-Regular.ttf'),
  });
  return (
    <RNText
      {...rest}
      style={[
        {
          color: theme.color.text,
          fontSize: size,
          lineHeight: Math.round(size * 1.1),
          letterSpacing: -0.01 * size,
          ...(loaded ? { fontFamily: SERIF_FAMILY } : { fontWeight: '700' as const }),
        },
        style,
      ]}
    >
      {children}
    </RNText>
  );
}

/** The serif's family name once loaded, undefined until then (the caller keeps its own face). */
export function useSerifFamily(): string | undefined {
  const [loaded] = useFonts({
    [SERIF_FAMILY]: require('../../../assets/fonts/InstrumentSerif-Regular.ttf'),
  });
  return loaded ? SERIF_FAMILY : undefined;
}

/** A small pill: a status, a day count, a suggestion. 28dp tall. */
export function CapsuleChip({
  label,
  tone = 'muted',
  onPress,
  icon,
}: {
  label: string;
  tone?: 'muted' | 'positive' | 'accent';
  onPress?: () => void;
  icon?: React.ReactNode;
}) {
  const theme = useTheme();
  const accent = useCalmAccent();
  const bg =
    tone === 'positive'
      ? theme.color.positiveSoft
      : tone === 'accent'
        ? theme.color.brandSoft
        : theme.color.surfaceMuted;
  const ink =
    tone === 'positive' ? theme.color.positive : tone === 'accent' ? accent : theme.color.textMuted;
  const body = (
    <Row
      style={{
        height: 28,
        paddingHorizontal: theme.spacing.md,
        borderRadius: theme.radius.pill,
        backgroundColor: bg,
        alignItems: 'center',
        gap: theme.spacing.xs,
        alignSelf: 'flex-start',
      }}
    >
      {icon}
      <Text variant="caption" numberOfLines={1} style={{ color: ink, fontWeight: '600' }}>
        {label}
      </Text>
    </Row>
  );
  if (!onPress) return body;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={{ top: 6, bottom: 6 }}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1, maxWidth: '100%' })}
    >
      {body}
    </Pressable>
  );
}

/** A capsule button, 36dp: `dark` is the primary, `ghost` the quiet one, `light` sits on dark. */
export function CapsuleButton({
  label,
  onPress,
  variant = 'dark',
  disabled,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: 'dark' | 'ghost' | 'light';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const bg =
    variant === 'dark'
      ? theme.color.selectedFill
      : variant === 'light'
        ? theme.color.fixedWhite
        : theme.color.surfaceMuted;
  const ink =
    variant === 'dark'
      ? theme.color.onSelectedFill
      : variant === 'light'
        ? theme.color.selectedFill
        : theme.color.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(disabled) }}
      hitSlop={{ top: 4, bottom: 4 }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        {
          height: 36,
          paddingHorizontal: theme.spacing.lg,
          borderRadius: theme.radius.pill,
          backgroundColor: bg,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: disabled ? 0.45 : pressed ? 0.8 : 1,
        },
        style,
      ]}
    >
      <Text numberOfLines={1} style={{ color: ink, fontWeight: '600', fontSize: 14 }}>
        {label}
      </Text>
    </Pressable>
  );
}

/** A round 32dp control (bell, back, history) on the page. */
export function CalmRoundButton({
  children,
  label,
  onPress,
}: {
  children: React.ReactNode;
  label: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => ({
        width: 36,
        height: 36,
        borderRadius: theme.radius.pill,
        backgroundColor: theme.color.surface,
        borderWidth: 1,
        borderColor: theme.color.border,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.7 : 1,
      })}
    >
      {children}
    </Pressable>
  );
}

/** A small round initial in a pastel tint, the people avatar of the mockups. */
export function CapsuleDot({ letter, size = 28 }: { letter: string; size?: number }) {
  const theme = useTheme();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: theme.radius.pill,
        backgroundColor: theme.color.brandSoft,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text variant="micro" style={{ fontWeight: '700', color: theme.color.brand }}>
        {letter}
      </Text>
    </View>
  );
}
