import type { ReactNode, Ref } from 'react';
import {
  View,
  type GestureResponderEvent,
  type PressableProps,
  type ViewStyle,
} from 'react-native';

import { hapticSelect, hapticWarning } from '../haptics';
import { AnimatedPressable, usePressScale } from '../pressFeedback';
import { useTheme } from '../theme';
import { useSingleAction } from '../useSingleAction';
import { Text } from './Text';

/**
 * `onBrand` and `onBrandOutline` are the pair that sits on the brand panel:
 * purple-on-purple is invisible there, so the filled one inverts to white with
 * a purple label and its partner is an outline in the panel's own white.
 *
 * `danger` is for the small number of actions that cannot be undone — erasing
 * an account, and nothing else so far. It is filled rather than outlined so it
 * cannot be mistaken for the secondary button beside it, and it borrows the
 * semantic negative colour deliberately: in this app red already means money
 * leaving, and a destructive action is the same warning in a different place.
 *
 * `ghostDanger` is the quieter cousin: a chromeless button (like `ghost`) but
 * with a red label, for the leave-and-archive kind of action that reads as a
 * warning without shouting like a filled block — it sits at the foot of a
 * settings screen, not in the main flow.
 */
export type ButtonVariant =
  | 'primary'
  | 'brand'
  | 'secondary'
  | 'ghost'
  | 'ghostDanger'
  | 'onBrand'
  | 'onBrandOutline'
  | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends Omit<PressableProps, 'style' | 'children'> {
  label: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
  fullWidth?: boolean;
  style?: ViewStyle;
  /**
   * Lets the button be pressed as fast as a finger can move, for the controls
   * whose repeats are meant: a stepper's + and -, a keypad digit. Everything
   * else swallows the second half of a double tap — see `useSingleAction`.
   */
  repeatable?: boolean;
}

export function Button({
  label,
  variant = 'primary',
  size = 'md',
  icon,
  fullWidth = false,
  style,
  disabled,
  repeatable = false,
  onPress,
  onPressIn,
  onPressOut,
  ...rest
}: ButtonProps) {
  const theme = useTheme();
  // A destructive action warns under the finger; a repeatable one (stepper, keypad) ticks.
  const press = useSingleAction(
    onPress
      ? (event: GestureResponderEvent) => {
          if (variant === 'danger') hapticWarning();
          else if (repeatable) hapticSelect();
          return onPress(event);
        }
      : undefined,
    { repeatable },
  );
  const { pressed, scaleStyle, handlers } = usePressScale(undefined, { onPressIn, onPressOut });
  const height = theme.scenic
    ? size === 'sm'
      ? 38
      : size === 'lg'
        ? 56
        : 48
    : size === 'sm'
      ? 36
      : size === 'lg'
        ? 50
        : 48;
  const paddingHorizontal = size === 'sm' ? theme.spacing.lg : theme.spacing.xxl;

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      // A 36-38pt small button plus this reaches the 48dp Android target.
      hitSlop={size === 'sm' ? { top: 6, bottom: 6 } : undefined}
      style={[
        {
          // minHeight, not height: at a large font scale the label grows and must not clip.
          minHeight: height,
          paddingHorizontal,
          borderRadius: theme.scenic ? theme.radius.pill : theme.radius.md,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: theme.spacing.sm,
          alignSelf: fullWidth ? 'stretch' : 'flex-start',
          backgroundColor:
            variant === 'primary'
              ? pressed
                ? theme.color.buttonPrimaryPressed
                : theme.color.buttonPrimary
              : variant === 'brand'
                ? pressed
                  ? theme.color.brandPressed
                  : theme.color.brand
                : variant === 'danger'
                  ? theme.color.negativeText
                  : variant === 'secondary'
                    ? theme.color.brandSoft
                    : variant === 'onBrand'
                      ? theme.color.onBrand
                      : variant === 'onBrandOutline'
                        ? pressed
                          ? '#FFFFFF29'
                          : '#FFFFFF1F'
                        : 'transparent',
          borderWidth: variant === 'onBrandOutline' ? 1 : 0,
          borderColor: variant === 'onBrandOutline' ? '#FFFFFF5C' : undefined,
          opacity: disabled
            ? 0.45
            : (variant === 'onBrand' || variant === 'danger') && pressed
              ? 0.9
              : 1,
        },
        variant === 'primary' && !disabled && theme.shadow.soft,
        style,
        scaleStyle,
      ]}
      {...rest}
      {...handlers}
      onPress={press}
    >
      {icon}
      <Text
        // One line, always. A button is a fixed-height pill; a label that wraps
        // inside one does not make the pill taller, it makes the row of pills
        // it sits in look broken — and the languages this app ships in do not
        // agree about how long a word is. Truncation is the honest failure
        // here, and it is a signal to shorten the label rather than to widen
        // the button.
        numberOfLines={1}
        // At a large font the label shrinks a little rather than ending in an ellipsis.
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        variant={size === 'sm' ? 'caption' : 'subheading'}
        tone={
          variant === 'primary'
            ? 'onButtonPrimary'
            : variant === 'onBrandOutline'
              ? 'fixedWhite'
              : variant === 'brand' || variant === 'danger'
                ? 'onBrand'
                : variant === 'ghostDanger'
                  ? 'negative'
                  : 'brand'
        }
      >
        {label}
      </Text>
    </AnimatedPressable>
  );
}

/** Circular icon button — the header controls on the reference boards. */
export function IconButton({
  children,
  label,
  onPress,
  tone = 'surface',
  badge = false,
  repeatable = false,
  buttonRef,
}: {
  /** To measure the button for a menu that drops from it. */
  buttonRef?: Ref<View>;
  children: ReactNode;
  label: string;
  onPress?: () => void;
  tone?: 'surface' | 'brand';
  badge?: boolean;
  /** See `ButtonProps.repeatable` — off by default, one tap is one action. */
  repeatable?: boolean;
}) {
  const theme = useTheme();
  const press = useSingleAction(onPress, { repeatable });
  const { scaleStyle, handlers } = usePressScale();
  return (
    <AnimatedPressable
      ref={buttonRef}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={press}
      {...handlers}
      // The 44 circle plus this is the 48dp Android target; the look is unchanged.
      hitSlop={2}
      style={[
        {
          width: 44,
          height: 44,
          borderRadius: theme.radius.pill,
          alignItems: 'center',
          justifyContent: 'center',
          // Default (surface) is a bare icon — no chip, no shadow — so a top bar
          // reads as just its icons and their actions. `brand` stays a filled
          // circle: it marks the one deliberate call to action, not navigation.
          backgroundColor: tone === 'brand' ? theme.color.brand : 'transparent',
        },
        tone === 'brand' ? theme.shadow.soft : null,
        scaleStyle,
      ]}
    >
      {children}
      {badge ? (
        <View
          style={{
            position: 'absolute',
            top: 10,
            right: 11,
            width: 8,
            height: 8,
            borderRadius: 4,
            backgroundColor: theme.color.negative,
          }}
        />
      ) : null}
    </AnimatedPressable>
  );
}

/**
 * A round icon-only floating action button. `label` is not drawn — it is the
 * accessibility name, so the control still announces what it does. The circle
 * matches the dashboard's add button (52pt) so the two primary "+" controls
 * read as the same affordance across screens.
 */
export function Fab({
  onPress,
  label,
  icon,
}: {
  onPress?: () => void;
  label: string;
  icon: ReactNode;
}) {
  const theme = useTheme();
  const press = useSingleAction(onPress);
  const { pressed, scaleStyle, handlers } = usePressScale();
  const size = 52;
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={press}
      {...handlers}
      style={[
        {
          position: 'absolute',
          right: theme.spacing.xl,
          bottom: 108,
          width: size,
          height: size,
          borderRadius: size / 2,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: pressed ? theme.color.brandPressed : theme.color.brand,
        },
        theme.shadow.lifted,
        scaleStyle,
      ]}
    >
      {icon}
    </AnimatedPressable>
  );
}
