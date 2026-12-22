/** The thin bar of a calm screen: how much of a limit is used. */

import { View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { useTheme } from '@waves/ui';

import { useEasedValue } from '@/lib/anim';
import { useCrossedLimit } from '@/lib/limitHaptic';

export function CalmBar({ ratio, over = false }: { ratio: number; over?: boolean }) {
  const theme = useTheme();
  const pct = Math.max(0, Math.min(1, ratio)) * 100;
  const shown = useEasedValue(pct);
  useCrossedLimit(over);
  const fill = useAnimatedStyle(() => ({ width: `${shown.get()}%` }));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct) }}
      style={{
        height: 6,
        borderRadius: 3,
        overflow: 'hidden',
        backgroundColor: theme.color.border,
      }}
    >
      <Animated.View
        style={[
          {
            height: 6,
            borderRadius: 3,
            backgroundColor: over ? theme.color.negative : theme.color.brand,
          },
          fill,
        ]}
      />
    </View>
  );
}
