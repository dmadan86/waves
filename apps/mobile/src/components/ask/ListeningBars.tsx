/**
 * A single row of voice bars under the manta: flat dots while it is quiet, bars rising with
 * the real microphone level (never a made-up movement: no level, no height). Still under
 * reduced motion. One looping phase shapes the bars; the level drives their height.
 */

import { useEffect } from 'react';
import { View } from 'react-native';
import Reanimated, {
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

const BARS = 21;
const MAX = 34;

function Bar({
  index,
  count,
  level,
  phase,
  color,
}: {
  index: number;
  count: number;
  level: SharedValue<number>;
  phase: SharedValue<number>;
  color: string;
}) {
  // Tallest in the middle, tapering to both ends.
  const reach = 1 - Math.abs(index - (count - 1) / 2) / (count / 2 + 1);
  const style = useAnimatedStyle(() => {
    const wobble = 0.35 + 0.65 * Math.abs(Math.sin(phase.value * 2 + index * 1.7));
    return { height: 4 + level.value * MAX * reach * wobble };
  });
  return (
    <Reanimated.View
      style={[{ width: 3, borderRadius: 2, backgroundColor: color, opacity: 0.8 }, style]}
    />
  );
}

/** `count` bars: 21 under the manta, fewer when a row of them flanks it. */
export function ListeningBars({
  level,
  count = BARS,
}: {
  level: SharedValue<number>;
  count?: number;
}) {
  const theme = useTheme();
  const reduce = useReducedMotion();
  const phase = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    phase.value = withRepeat(
      withTiming(Math.PI * 2, { duration: 2600, easing: Easing.linear }),
      -1,
    );
    return () => cancelAnimation(phase);
  }, [phase, reduce]);
  // Reduced motion: a level that never moves, so the bars stay as flat dots.
  const still = useSharedValue(0);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
        height: MAX + 8,
      }}
    >
      {Array.from({ length: count }, (_, i) => (
        <Bar
          key={i}
          index={i}
          count={count}
          level={reduce ? still : level}
          phase={phase}
          color={theme.color.brand}
        />
      ))}
    </View>
  );
}
