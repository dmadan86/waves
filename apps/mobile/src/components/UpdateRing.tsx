/**
 * The update card's picture: the Waves mark on its brand tile, inside a ring
 * that fills as the new version downloads and closes once it is in.
 *
 * While Play has not said how big the download is, the ring shows a short arc
 * rather than a number nobody knows.
 */

import { useEffect, useState } from 'react';
import { Animated, View } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { Gradient, useTheme } from '@waves/ui';

import { WaveMark } from '@/components/WaveMark';
import { useReducedMotion } from '@/lib/reducedMotion';
import { ringShare, type UpdatePhase } from '@/lib/storeUpdatePhase';

const SIZE = 44;
const STROKE = 3;
const TILE = 32;
const RADIUS = (SIZE - STROKE) / 2;
const LENGTH = 2 * Math.PI * RADIUS;

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export function UpdateRing({ phase }: { phase: UpdatePhase }) {
  const theme = useTheme();
  const reduce = useReducedMotion();
  /** The mark at rest: its shimmer belongs to the splash. */
  const atRest = useSharedValue(1);
  const share = ringShare(phase);
  const [fill] = useState(() => new Animated.Value(share));

  useEffect(() => {
    if (reduce) {
      fill.setValue(share);
      return;
    }
    const run = Animated.timing(fill, { toValue: share, duration: 300, useNativeDriver: false });
    run.start();
    return () => run.stop();
  }, [fill, share, reduce]);

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' }}
    >
      {share > 0 ? (
        <Svg
          width={SIZE}
          height={SIZE}
          style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}
        >
          <Circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            stroke={theme.color.brandSoft}
            strokeWidth={STROKE}
            fill="none"
          />
          <AnimatedCircle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            stroke={theme.color.brand}
            strokeWidth={STROKE}
            strokeLinecap="round"
            strokeDasharray={[LENGTH, LENGTH]}
            strokeDashoffset={fill.interpolate({ inputRange: [0, 1], outputRange: [LENGTH, 0] })}
            fill="none"
          />
        </Svg>
      ) : null}
      <Gradient
        colors={theme.gradient.brand}
        radius={TILE / 2}
        style={{ width: TILE, height: TILE, alignItems: 'center', justifyContent: 'center' }}
      >
        <WaveMark size={TILE} progress={atRest} />
      </Gradient>
    </View>
  );
}
