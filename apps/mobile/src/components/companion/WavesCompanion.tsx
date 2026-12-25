/**
 * The animated Waves companion. This file is the motion: breathing and
 * blinking at rest, swelling with the microphone while listening, a calm pulse
 * while processing, a tilt when it needs an answer, a happy pop on success,
 * and stillness on error. The drawing is DropArt, so the character can be
 * swapped without touching this. Reduced motion draws it still; the loop stops
 * when the app is backgrounded or the component unmounts.
 */

import { useEffect } from 'react';
import { AppState, useWindowDimensions, View } from 'react-native';
import Reanimated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { useTheme } from '@waves/ui';

import { useReducedMotion } from '@/lib/reducedMotion';

import { DropArt, type CompanionMood } from './DropArt';
import { Manta3D, type MantaCheer } from './Manta3D';
import { mantaWidth } from './mantaTheme';

export type { CompanionMood };

const LOOP_MS = 5200;

/** Which mascot draws: the 3D Blue Manta, or the original water drop. One constant swaps it. */
export const COMPANION_ART: 'manta3d' | 'drop' = 'manta3d';

export function WavesCompanion(props: {
  mood: CompanionMood;
  /** The microphone's eased 0..1 level while listening. */
  level?: SharedValue<number> | null;
  size?: number;
  /** Manta only: bump `n` for a hop (small) or a save twirl (big). */
  cheer?: MantaCheer | null;
}) {
  return COMPANION_ART === 'manta3d' ? <MantaCompanion {...props} /> : <DropCompanion {...props} />;
}

/** The manta, wider than tall: `size` is the drop's width, so it scales with the same call sites. */
function MantaCompanion({
  mood,
  level,
  size = 120,
  cheer,
}: {
  mood: CompanionMood;
  level?: SharedValue<number> | null;
  size?: number;
  cheer?: MantaCheer | null;
}) {
  const { width: windowWidth } = useWindowDimensions();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ alignItems: 'center', justifyContent: 'center' }}
    >
      <Manta3D mood={mood} level={level} width={mantaWidth(size, windowWidth)} cheer={cheer} />
    </View>
  );
}

function DropCompanion({
  mood,
  level,
  size = 120,
}: {
  mood: CompanionMood;
  /** The microphone's eased 0..1 level while listening. */
  level?: SharedValue<number> | null;
  size?: number;
}) {
  const theme = useTheme();
  const reduce = useReducedMotion();
  const phase = useSharedValue(0);
  const eye = useSharedValue(1);
  const pop = useSharedValue(1);
  const zero = useSharedValue(0);
  const amp = level ?? zero;

  // One looping phase drives breathing, pulsing and blinking; it stops in the background.
  useEffect(() => {
    if (reduce) return;
    const run = (): void => {
      phase.value = 0;
      phase.value = withRepeat(
        withTiming(Math.PI * 2, { duration: LOOP_MS, easing: Easing.linear }),
        -1,
      );
    };
    const stop = (): void => cancelAnimation(phase);
    run();
    const sub = AppState.addEventListener('change', (state) =>
      state === 'active' ? run() : stop(),
    );
    return () => {
      sub.remove();
      stop();
    };
  }, [phase, reduce]);

  useEffect(() => {
    cancelAnimation(pop);
    pop.value = 1;
    if (mood === 'success' && !reduce) {
      pop.value = withSequence(
        withTiming(0.9, { duration: 90 }),
        withSpring(1, { damping: 7, stiffness: 160 }),
      );
    }
  }, [mood, reduce, pop]);

  const body = useAnimatedStyle(() => {
    const t = phase.value;
    let scale = 1;
    let rotate = 0;
    if (mood === 'idle') scale = 1 + 0.025 * Math.sin(t);
    else if (mood === 'listening') scale = 1 + 0.14 * amp.value + 0.01 * Math.sin(t * 2);
    else if (mood === 'processing') scale = 1 + 0.05 * Math.sin(t * 3);
    else if (mood === 'clarify') {
      scale = 1.02;
      rotate = 5;
    }
    // Blink: a short shut in the loop's last stretch, only when resting or attentive.
    const frac = t / (Math.PI * 2);
    const blinking = (mood === 'idle' || mood === 'clarify') && frac > 0.9 && frac < 0.94;
    eye.value = blinking ? 0 : 1;
    return { transform: [{ scale: scale * pop.value }, { rotate: `${rotate}deg` }] };
  });

  return (
    <Reanimated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ alignItems: 'center', justifyContent: 'center' }, body]}
    >
      <DropArt
        mood={mood}
        eye={eye}
        size={size}
        body={theme.color.brand}
        ink={theme.color.onBrand}
        shine="#FFFFFF"
      />
    </Reanimated.View>
  );
}
