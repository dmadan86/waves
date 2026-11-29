/**
 * The one way a figure changes on screen: when `value` changes, the new figure fades in while
 * rising 4dp (180ms, strong ease-out), so a total that moved after a save, a settle or a period
 * switch reads as "this changed" instead of blinking. Nothing plays on first mount (the screen's
 * own arrival covers that) and nothing at all under reduced motion. Wrap the figure's Text, keyed
 * by the formatted string; never use it on something that changes many times a second.
 */

import { useState, type ReactNode } from 'react';
import type { ViewStyle } from 'react-native';
import Animated, { withTiming, type EntryExitAnimationFunction } from 'react-native-reanimated';

import { EASE_OUT } from '@/lib/anim';
import { useReducedMotion } from '@/lib/reducedMotion';

export const TICK_MS = 180;

const tickEntering: EntryExitAnimationFunction = () => {
  'worklet';
  return {
    initialValues: { opacity: 0, transform: [{ translateY: 4 }] },
    animations: {
      opacity: withTiming(1, { duration: TICK_MS, easing: EASE_OUT }),
      transform: [{ translateY: withTiming(0, { duration: TICK_MS, easing: EASE_OUT }) }],
    },
  };
};

export function ValueTick({
  value,
  style,
  children,
}: {
  /** The formatted figure; a change of it plays the tick. */
  value: string;
  style?: ViewStyle;
  children: ReactNode;
}) {
  const reduceMotion = useReducedMotion();
  // Derived in render: has the value moved since mount? (A ref would be read during render.)
  const [prev, setPrev] = useState(value);
  const [moved, setMoved] = useState(false);
  if (value !== prev) {
    setPrev(value);
    setMoved(true);
  }
  return (
    <Animated.View
      key={value}
      style={style}
      entering={moved && !reduceMotion ? tickEntering : undefined}
    >
      {children}
    </Animated.View>
  );
}
