/**
 * What the scenic headers share: the status bar over a coloured header, the
 * crossfade between a header's two faces, and `HeroPillButton`, the white pill
 * whose label is drawn in the gradient's own darkest stop, which is why it takes
 * the stops rather than a colour.
 */

import { useCallback, useEffect } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { Pressable, type ViewStyle } from 'react-native';
import { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { iconSize, Text, useTheme } from '@waves/ui';

import { useReducedMotion } from '@/lib/reducedMotion';

/**
 * Light status-bar icons for as long as a hero screen is the one you are on.
 *
 * The panel runs up under the status bar, and the root layout sets the clock
 * and the battery to *dark* ink whenever the light theme is on — dark glyphs on
 * a deep indigo wash, which is exactly the contrast failure the hero is
 * otherwise designed around.
 *
 * Scoped to focus rather than to mount, which is the whole reason this is a
 * hook and not a `<StatusBar style="light" />` in the tree. A tab screen does
 * not unmount when you leave it: Review would go on holding the status bar
 * light after you had walked to Friends, and white glyphs on a white screen is
 * a worse bug than the one being fixed. On focus it takes the bar; on blur it
 * hands it back to whatever the theme says at rest.
 */
export function useHeroStatusBar(style: 'light' | 'dark' = 'light'): void {
  const theme = useTheme();
  const resting = theme.scheme === 'dark' ? 'light' : 'dark';
  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle(style);
      return () => setStatusBarStyle(resting);
    }, [style, resting]),
  );
}

/**
 * The 150ms ease between a hero's two faces — what it says at rest and what it
 * says once a selection is under way. Both faces stay mounted, one laid over
 * the other, and this crossfades between them rather than swapping with a cut:
 * the resting face eases up and out as the overlay eases in from below. Friends'
 * top row (title/actions → close/count/merge) and Review's balance figure
 * (count waiting → count selected) both ride this exact value and timing,
 * which is why the two panels read as the same gesture on two different lists
 * rather than two separately-tuned ones.
 */
export function useHeroCrossfade(active: boolean) {
  const reduceMotion = useReducedMotion();
  const sel = useSharedValue(active ? 1 : 0);
  useEffect(() => {
    sel.set(reduceMotion ? (active ? 1 : 0) : withTiming(active ? 1 : 0, { duration: 150 }));
  }, [active, reduceMotion, sel]);
  const restingStyle = useAnimatedStyle(() => ({
    opacity: 1 - sel.get(),
    transform: [{ translateY: sel.get() * -6 }],
  }));
  const overlayStyle = useAnimatedStyle(() => ({
    opacity: sel.get(),
    transform: [{ translateY: (1 - sel.get()) * 6 }],
  }));
  return { restingStyle, overlayStyle };
}

/**
 * The hero's primary action: a white pill whose ink is the gradient's darkest
 * stop, so the one solid shape on the panel is unmistakably the thing to press.
 *
 * It takes the stops rather than a colour because that darkest stop is the only
 * value guaranteed to clear contrast against white on whichever wash the panel
 * happens to be wearing — the group hero changes its gradient with the balance.
 */
export function HeroPillButton({
  label,
  spokenLabel,
  icon,
  trailingIcon,
  gradient,
  onPress,
  onLongPress,
  disabled,
  variant = 'solid',
  style,
}: {
  label: string;
  /**
   * What a screen reader says, when the drawn label is deliberately shorter
   * than the action. "Expense" under a plus is unambiguous to look at and
   * weak to hear on its own — it could be a heading. Sighted readers get the
   * short word in context; everyone else gets the verb.
   */
  spokenLabel?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  trailingIcon?: keyof typeof Ionicons.glyphMap;
  gradient: readonly string[];
  onPress: () => void;
  /**
   * A second, faster way into the same thing — the dashboard's add-expense
   * raises the type/scan/speak sheet on a hold. Given here rather than left to
   * the caller to wrap, because a hold on a `Pressable` is the pill's own
   * gesture and wrapping it in another pressable would eat the tap.
   */
  onLongPress?: () => void;
  disabled?: boolean;
  /**
   * `outline` is the same pill with the fill taken out: white ink inside a
   * translucent white hairline — the face the group hero's "reject" already
   * wears beside its solid "confirm". It is what a *second* labelled action on
   * a panel gets, because two white pills side by side are two primaries and
   * leave nothing for the eye to land on first.
   */
  variant?: 'solid' | 'outline';
  style?: ViewStyle;
}) {
  const theme = useTheme();
  const solid = variant === 'solid';
  // Filled, the ink is the wash's own darkest stop on white; hollow, the pill
  // *is* the wash, so the ink is the white everything else on the panel uses.
  const ink = solid ? (gradient[0] ?? theme.color.brand) : theme.color.fixedWhite;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spokenLabel ?? label}
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={250}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: theme.spacing.xs,
        paddingVertical: theme.spacing.sm,
        paddingHorizontal: theme.spacing.lg,
        borderRadius: theme.radius.pill,
        backgroundColor: solid ? '#FFFFFF' : 'transparent',
        borderWidth: solid ? 0 : 1,
        borderColor: 'rgba(255, 255, 255, 0.5)',
        opacity: disabled ? 0.6 : pressed ? 0.85 : 1,
        ...style,
      })}
    >
      {icon ? <Ionicons name={icon} size={iconSize.lg} color={ink} /> : null}
      <Text variant="subheading" style={{ color: ink }} numberOfLines={1}>
        {label}
      </Text>
      {trailingIcon ? <Ionicons name={trailingIcon} size={iconSize.md} color={ink} /> : null}
    </Pressable>
  );
}
