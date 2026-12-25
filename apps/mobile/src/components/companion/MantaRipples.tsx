/**
 * The ground ripples under the 3D manta: three rings that grow and brighten with the same
 * microphone level the manta swims to. Plain SVG on the UI thread; the mascot itself is the
 * GLB, this is only the water it floats over. Still when reduced motion is on.
 */

import { useEffect } from 'react';
import { AppState } from 'react-native';
import Reanimated, {
  useAnimatedProps,
  useFrameCallback,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Ellipse } from 'react-native-svg';

import { useTheme } from '@waves/ui';

import { advancePhase, clamp, frameSeconds, ripple, smoothLevel } from '@/lib/voice/mantaMotion';
import { useReducedMotion } from '@/lib/reducedMotion';

const AnimatedEllipse = Reanimated.createAnimatedComponent(Ellipse);

/** Ring sizes in a 100 x 24 box, and how strong each is at rest. */
const RINGS = [
  { rx: 17, ry: 3.2, op: 0.3 },
  { rx: 28, ry: 5.2, op: 0.2 },
  { rx: 40, ry: 7.4, op: 0.12 },
] as const;

function assign(target: SharedValue<number>, value: number): void {
  target.value = value;
}

export function MantaRipples({
  level,
  listening,
  width,
}: {
  level?: SharedValue<number> | null;
  listening: boolean;
  width: number;
}) {
  const theme = useTheme();
  const reduce = useReducedMotion();
  const phase = useSharedValue(1.2);
  const mic = useSharedValue(0);
  const zero = useSharedValue(0);
  const on = useSharedValue(listening ? 1 : 0);
  const src = level ?? zero;

  useEffect(() => {
    assign(on, listening ? 1 : 0);
  }, [listening, on]);

  const frame = useFrameCallback((info) => {
    'worklet';
    const dt = frameSeconds(info.timeSincePreviousFrame);
    mic.value = smoothLevel(mic.value, on.value ? clamp(src.value) : 0, dt);
    phase.value = advancePhase(phase.value, dt, mic.value, 1);
  }, false);

  useEffect(() => {
    if (reduce) {
      frame.setActive(false);
      return;
    }
    frame.setActive(AppState.currentState === 'active');
    const sub = AppState.addEventListener('change', (state) => frame.setActive(state === 'active'));
    return () => {
      sub.remove();
      frame.setActive(false);
    };
  }, [frame, reduce]);

  return (
    <Svg width={width} height={(width * 24) / 100} viewBox="0 0 100 24">
      {RINGS.map((ring, i) => (
        <Ring key={i} index={i} ring={ring} phase={phase} mic={mic} stroke={theme.color.brand} />
      ))}
    </Svg>
  );
}

function Ring({
  index,
  ring,
  phase,
  mic,
  stroke,
}: {
  index: number;
  ring: { rx: number; ry: number; op: number };
  phase: SharedValue<number>;
  mic: SharedValue<number>;
  stroke: string;
}) {
  const props = useAnimatedProps(() => {
    const { grow, alpha } = ripple(phase.value, mic.value, index, RINGS.length);
    const k = 0.78 + 0.5 * grow * (0.3 + 0.7 * mic.value);
    return {
      rx: ring.rx * k,
      ry: ring.ry * k,
      strokeOpacity: Math.min(1, ring.op * (0.5 + alpha * 4)),
    };
  });
  return (
    <AnimatedEllipse
      cx={50}
      cy={12}
      rx={ring.rx}
      ry={ring.ry}
      fill="none"
      stroke={stroke}
      strokeWidth={0.7}
      animatedProps={props}
    />
  );
}
