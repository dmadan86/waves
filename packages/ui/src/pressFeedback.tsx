/**
 * Press feedback, built once for the shared primitives.
 *
 * A control answers under the finger: buttons and chips dip to 0.97 on a spring,
 * list rows take a highlight. Both run on core `Animated` with the native driver,
 * so the UI thread owns them and a busy JS thread cannot make them lag; neither
 * touches React state for the motion itself. (The UI package keeps Reanimated out
 * of its dependencies, the same reason `PillTabBar` uses core `Animated`.)
 *
 * Reduced motion: no scale. The row highlight is a colour, not travel, so it stays,
 * but it lets go at once instead of fading.
 */

import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, Pressable, type GestureResponderEvent } from 'react-native';

import { useReducedMotion } from './reducedMotion';
import { useTheme } from './theme';

/** The spring a press answers with: quick, barely overshooting, back to rest. */
export const PRESS_SPRING = { damping: 18, stiffness: 280, mass: 0.5 } as const;
/** Buttons and chips dip to this; large cards use `CARD_PRESS_SCALE`. */
export const PRESS_SCALE = 0.97;
export const CARD_PRESS_SCALE = 0.98;
/** How long a row's highlight takes to let go. */
export const WASH_OUT_MS = 150;

/** A Pressable whose `style` may carry animated values. Give it a plain style, not a function. */
export const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type PressHandler = ((event: GestureResponderEvent) => void) | null | undefined;

function both(own: () => void, theirs: PressHandler): (event: GestureResponderEvent) => void {
  return (event) => {
    own();
    theirs?.(event);
  };
}

/**
 * Scale on press. Spread `handlers` on an `AnimatedPressable` and add `scaleStyle`
 * to its style; `pressed` is there for the colour change a button already has.
 */
export function usePressScale(
  to: number = PRESS_SCALE,
  theirs: { onPressIn?: PressHandler; onPressOut?: PressHandler } = {},
) {
  const reduceMotion = useReducedMotion();
  const scale = useRef(new Animated.Value(1)).current;
  const [pressed, setPressed] = useState(false);
  const spring = useCallback(
    (toValue: number) => {
      if (reduceMotion) return;
      Animated.spring(scale, { toValue, ...PRESS_SPRING, useNativeDriver: true }).start();
    },
    [reduceMotion, scale],
  );
  return {
    pressed,
    scaleStyle: { transform: [{ scale }] },
    handlers: {
      onPressIn: both(() => {
        setPressed(true);
        spring(to);
      }, theirs.onPressIn),
      onPressOut: both(() => {
        setPressed(false);
        spring(1);
      }, theirs.onPressOut),
    },
  };
}

/**
 * A row highlight: `surfaceMuted` at once on press-in, fading back over 150 ms.
 * Put `wash` as the first child of the Pressable (it is absolutely filled and
 * ignores touches), and spread `handlers` on the Pressable.
 */
export function usePressWash(theirs: { onPressIn?: PressHandler; onPressOut?: PressHandler } = {}) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const level = useRef(new Animated.Value(0)).current;
  const wash: ReactNode = (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        backgroundColor: theme.color.surfaceMuted,
        opacity: level,
      }}
    />
  );
  return {
    wash,
    handlers: {
      onPressIn: both(() => {
        level.stopAnimation();
        level.setValue(1);
      }, theirs.onPressIn),
      onPressOut: both(() => {
        if (reduceMotion) {
          level.setValue(0);
          return;
        }
        Animated.timing(level, {
          toValue: 0,
          duration: WASH_OUT_MS,
          easing: Easing.bezier(0.23, 1, 0.32, 1),
          useNativeDriver: true,
        }).start();
      }, theirs.onPressOut),
    },
  };
}
