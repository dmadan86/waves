/**
 * Loops for the first-run story. One shared clock (0..1) drives every beat of a page;
 * under reduced motion there is no clock and each piece shows its finished frame.
 */

import { useEffect, type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { useTheme } from '@waves/ui';

import { useReducedMotion } from '@/lib/reducedMotion';

export type Clock = SharedValue<number> | null;

/** A repeating 0..1 clock, or null when the person asked for less motion. */
export function useLoop(ms: number): Clock {
  const reduce = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    t.value = 0;
    t.value = withRepeat(withTiming(1, { duration: ms, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(t);
  }, [reduce, ms, t]);
  return reduce ? null : t;
}

const FADE = 0.04;
/** 1 inside the window [a, b], easing to 0 over FADE either side. */
function inside(v: number, a: number, b: number): number {
  'worklet';
  return Math.min(1, Math.max(0, (v - a) / FADE)) * Math.min(1, Math.max(0, (b - v) / FADE));
}

/**
 * `hide` (default): shown, except it leaves between a and b and comes back (the card that is
 * "written" mid-loop). `show`: shown only between a and b (an alternate frame); without a
 * clock it is shown only when `still` is set, so the still frame is the complete one.
 */
export function Beat({
  t,
  a,
  b,
  mode = 'hide',
  rise = false,
  still = false,
  style,
  children,
}: {
  t: Clock;
  a: number;
  b: number;
  mode?: 'hide' | 'show';
  rise?: boolean;
  still?: boolean;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const animated = useAnimatedStyle(() => {
    if (!t) return { opacity: mode === 'show' && !still ? 0 : 1 };
    const w = inside(t.value, a, b);
    const o = mode === 'show' ? w : 1 - w;
    return { opacity: o, transform: [{ translateY: rise ? (1 - o) * 10 : 0 }] };
  });
  return <Animated.View style={[style, animated]}>{children}</Animated.View>;
}

/** One bar of the voice waveform; still, it rests at full height. */
export function WaveBar({ t, phase, height }: { t: Clock; phase: number; height: number }) {
  const theme = useTheme();
  const animated = useAnimatedStyle(() => {
    if (!t) return {};
    const x = (t.value * 8 + phase) % 1;
    return { transform: [{ scaleY: 1 - 0.65 * Math.abs(Math.sin(x * Math.PI)) }] };
  });
  return (
    <Animated.View
      style={[{ width: 3, height, borderRadius: 2, backgroundColor: theme.color.brand }, animated]}
    />
  );
}
