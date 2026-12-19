/**
 * The emblem with a symmetric bar waveform growing left and right of it: a
 * flat dotted line while it is quiet, bars rising with the mic's level. One
 * looping phase and the level drive every bar on the UI thread.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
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

import { iconSize, useTheme } from '@waves/ui';

import { useReducedMotion } from '@/lib/reducedMotion';

const BARS = 13;
const MAX = 40;

function Bar({
  index,
  level,
  phase,
  color,
}: {
  index: number;
  level: SharedValue<number>;
  phase: SharedValue<number>;
  color: string;
}) {
  // Bars nearer the emblem are taller.
  const reach = 1 - index / (BARS + 2);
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

export function ListeningBars({ level }: { level: SharedValue<number> }) {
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
  const side = (flip: boolean) => {
    const order = Array.from({ length: BARS }, (_, i) => i);
    return (
      <View
        style={{
          flex: 1,
          flexDirection: flip ? 'row' : 'row-reverse',
          alignItems: 'center',
          justifyContent: 'flex-start',
          gap: 4,
          height: MAX + 8,
          overflow: 'hidden',
        }}
      >
        {order.map((i) => (
          <Bar key={i} index={i} level={level} phase={phase} color={theme.color.textMuted} />
        ))}
      </View>
    );
  };
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md }}
    >
      {side(false)}
      <View
        style={{
          width: 76,
          height: 76,
          borderRadius: 38,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.color.brand,
        }}
      >
        <Ionicons name="water" size={iconSize.xl} color={theme.color.onBrand} />
      </View>
      {side(true)}
    </View>
  );
}
