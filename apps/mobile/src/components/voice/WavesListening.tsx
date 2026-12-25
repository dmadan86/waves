/**
 * The listening wave of Ask Waves: four layered sine waves flowing across the
 * stage. The mic's eased 0..1 `level` sets their height; one looping phase moves
 * them on the UI thread. Under reduced motion they are drawn still.
 */

import { useEffect } from 'react';
import { useWindowDimensions, View } from 'react-native';
import Reanimated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { useTheme } from '@waves/ui';

import { useReducedMotion } from '@/lib/reducedMotion';

export const WAVES_HEIGHT = 96;

const LAYERS = [
  { cycles: 1.0, phase: 0, amp: 1.0, opacity: 0.22, speed: 1 },
  { cycles: 1.4, phase: 1.3, amp: 0.8, opacity: 0.3, speed: -1 },
  { cycles: 2.0, phase: 2.6, amp: 0.6, opacity: 0.4, speed: 1 },
  { cycles: 2.8, phase: 3.9, amp: 0.42, opacity: 0.55, speed: -1 },
] as const;

function path(w: number, phase: number, level: number, i: number): string {
  'worklet';
  const l = LAYERS[i]!;
  const mid = WAVES_HEIGHT / 2;
  const reach = (mid - 4) * l.amp * (0.18 + 0.82 * level);
  let d = '';
  for (let k = 0; k <= 48; k++) {
    const f = k / 48;
    // Tapers to the edges so the wave floats instead of being cut off.
    const env = Math.sin(f * Math.PI);
    const y = mid + env * reach * Math.sin(f * l.cycles * Math.PI * 2 + l.speed * phase + l.phase);
    d += `${k === 0 ? 'M' : 'L'}${(f * w).toFixed(1)} ${y.toFixed(1)} `;
  }
  return d;
}

const AnimatedPath = Reanimated.createAnimatedComponent(Path);

function Layer({
  w,
  i,
  phase,
  level,
  color,
}: {
  w: number;
  i: number;
  phase: SharedValue<number>;
  level: SharedValue<number>;
  color: string;
}) {
  const props = useAnimatedProps(() => ({ d: path(w, phase.value, level.value, i) }));
  return (
    <AnimatedPath
      animatedProps={props}
      stroke={color}
      strokeOpacity={LAYERS[i]!.opacity}
      strokeWidth={3}
      strokeLinecap="round"
      fill="none"
    />
  );
}

export function WavesListening({
  level,
  height = WAVES_HEIGHT,
}: {
  level: SharedValue<number>;
  height?: number;
}) {
  const theme = useTheme();
  const reduce = useReducedMotion();
  const { width: screenW } = useWindowDimensions();
  const w = Math.max(160, screenW - 48);
  const phase = useSharedValue(0);
  const still = useSharedValue(0.4);
  useEffect(() => {
    if (reduce) return;
    phase.value = withRepeat(
      withTiming(Math.PI * 2, { duration: 3200, easing: Easing.linear }),
      -1,
    );
    return () => cancelAnimation(phase);
  }, [phase, reduce]);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ height, alignItems: 'center', justifyContent: 'center' }}
    >
      <Svg
        width={w}
        height={height}
        viewBox={`0 0 ${w} ${WAVES_HEIGHT}`}
        preserveAspectRatio="none"
      >
        {LAYERS.map((_, i) => (
          <Layer
            key={i}
            w={w}
            i={i}
            phase={phase}
            level={reduce ? still : level}
            color={theme.color.brand}
          />
        ))}
      </Svg>
    </View>
  );
}
