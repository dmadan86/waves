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

import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import { Row, Screen, Text, useTheme } from '@waves/ui';

import { useStrings } from '@/i18n';

const CALM_ACCENT = '#1E6BDB';

/** The calm screens' accent: the mockups' blue in light mode, the theme brand in dark. */
export function useCalmAccent(): string {
  const theme = useTheme();
  return theme.scheme === 'dark' ? theme.color.brand : CALM_ACCENT;
}

/**
 * The mockups' own colours for the calm screens in light mode (green chip, light-blue bars, blue
 * link, tile tints); dark mode keeps the theme's tokens so nothing turns unreadable.
 */
export function useCalmPalette() {
  const theme = useTheme();
  const light = theme.scheme !== 'dark';
  return {
    chipPositiveBg: light ? '#E3F3EA' : theme.color.positiveSoft,
    chipPositiveInk: light ? '#1C6B47' : theme.color.positive,
    chipMutedBg: light ? '#EDF1F8' : theme.color.surfaceMuted,
    bar: light ? '#BFD3F8' : `${theme.color.brand}55`,
    link: light ? '#1D4FA3' : theme.color.brand,
    avatarBg: light ? '#E1EBFD' : theme.color.brandSoft,
    avatarInk: light ? '#1D4FA3' : theme.color.brand,
    track: light ? '#E6EBF3' : theme.color.surfaceMuted,
    tiles: light ? { sky: '#E4EDFD', mint: '#E2F4EA', peach: '#F6ECD9', lilac: '#F1E6F7' } : null,
  };
}

/** The mockups' cool off-white page, in light mode; undefined keeps the theme's own page. */
export function useCalmPageColor(): string | undefined {
  const theme = useTheme();
  return theme.scheme === 'dark' ? undefined : '#F6F8FC';
}

/**
 * The soft blue glow in the page's top-right corner (the mockups' radial gradient). Render it
 * once, as a child of the screen root (see CalmScreen): inside a padded or clipping view it
 * would show an edge. The gradient reaches zero inside the box, so no edge can ever show.
 */
export function CalmGlow() {
  const theme = useTheme();
  if (theme.scheme === 'dark') return null;
  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', top: -110, end: -90, width: 300, height: 300 }}
    >
      <Svg width={300} height={300}>
        <Defs>
          <RadialGradient id="calmGlow" gradientUnits="userSpaceOnUse" cx={150} cy={150} r={212}>
            <Stop offset="0" stopColor="#6EA0FF" stopOpacity={0.4} />
            <Stop offset="0.7" stopColor="#6EA0FF" stopOpacity={0} />
            <Stop offset="1" stopColor="#6EA0FF" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x={0} y={0} width={300} height={300} fill="url(#calmGlow)" />
      </Svg>
    </View>
  );
}

/** A calm screen's root: the mockups' page colour and the glow, behind everything. */
export function CalmScreen({ children }: { children: React.ReactNode }) {
  const page = useCalmPageColor();
  return (
    <Screen edges={[]} style={page ? { backgroundColor: page } : undefined}>
      <CalmGlow />
      {children}
    </Screen>
  );
}

/**
 * A calm screen's section label: small, grey, upper case, with a blue link on the right. This is
 * the mockups' look; it knowingly departs from the design standard's "no uppercase labels" for
 * the calm screens only (upper-cased in code, so scripts without case are left as they are).
 */
export function CalmLabel({
  title,
  action,
}: {
  title: string;
  action?: { label: string; onPress: () => void };
}) {
  const theme = useTheme();
  const { link } = useCalmPalette();
  const { locale } = useStrings();
  return (
    <Row
      style={{ justifyContent: 'space-between', alignItems: 'center', marginTop: theme.spacing.xs }}
    >
      <Text
        accessibilityRole="header"
        style={{
          fontSize: 12,
          fontWeight: '600',
          letterSpacing: 0.7,
          color: theme.color.textMuted,
        }}
      >
        {title.toLocaleUpperCase(locale)}
      </Text>
      {action ? (
        <Pressable accessibilityRole="button" onPress={action.onPress} hitSlop={10}>
          <Text style={{ fontSize: 12, fontWeight: '600', color: link }}>{action.label}</Text>
        </Pressable>
      ) : null}
    </Row>
  );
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
  const pal = useCalmPalette();
  const bg =
    tone === 'positive'
      ? pal.chipPositiveBg
      : tone === 'accent'
        ? theme.color.brandSoft
        : pal.chipMutedBg;
  const ink =
    tone === 'positive' ? pal.chipPositiveInk : tone === 'accent' ? accent : theme.color.textMuted;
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
        width: 40,
        height: 40,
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
