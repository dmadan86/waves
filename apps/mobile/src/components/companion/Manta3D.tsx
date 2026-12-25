/**
 * The Blue Manta as real 3D: the supplied glTF (assets/mascot/manta/ocean-manta.glb)
 * drawn by three.js on an expo-gl context. Its vertex colours, smooth normals and seven morph
 * targets are used as they came; the weights follow the microphone level the voice screen
 * already has (never a second capture). The scene and loop live in lib/voice/mantaRunner
 * (tested with fakes); this file is the React shell: the GL surface, the ripples under it,
 * pause in the background, a still frame for reduced motion, cleanup on unmount, and a plain
 * listening indicator if 3D is unavailable.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { GLView } from 'expo-gl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { File, Paths } from 'expo-file-system';
import { AppState, PixelRatio, Pressable, View } from 'react-native';
import Reanimated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import * as THREE from 'three';

import { iconSize, Text, useTheme } from '@waves/ui';

import { useStrings } from '@/i18n';
import { useReducedMotion } from '@/lib/reducedMotion';
import type { MantaMood } from '@/lib/voice/mantaMotion';
import { loadMantaModel } from '@/lib/voice/mantaModel';
import { resetMantaTrace, traceManta } from '@/lib/voice/mantaTrace';
import { MORPH_NAMES } from '@/lib/voice/mantaMorph';
import { createMantaRunner, glLayout, type MantaRunner } from '@/lib/voice/mantaRunner';

import { MantaRipples } from './MantaRipples';
import { MANTA_ASPECT } from './mantaTheme';

/** Writes a shared value from a callback (the compiler lint treats a captured value as read-only). */
function fadeTo(target: SharedValue<number>, value: number, ms: number): void {
  target.value = ms > 0 ? withTiming(value, { duration: ms }) : value;
}

/**
 * A picture of the manta's first frame, saved on this phone, shown the instant a manta mounts and
 * blended into the live 3D one on its first frame (the GL context and model take a moment).
 * Bump the name when the model or camera changes so a stale picture is never shown.
 */
const posterFile = (): File => new File(Paths.cache, 'manta-poster-v1.png');
let posterUri: string | null | undefined;
export function readPoster(): string | null {
  if (posterUri === undefined) {
    try {
      const file = posterFile();
      posterUri = file.exists ? file.uri : null;
    } catch {
      posterUri = null;
    }
  }
  return posterUri;
}
async function savePoster(gl: unknown, runner: MantaRunner): Promise<void> {
  runner.drawStill();
  const shot = await GLView.takeSnapshotAsync(gl as never, { format: 'png' });
  const from = new File(typeof shot.uri === 'string' ? shot.uri : String(shot.uri));
  const to = posterFile();
  if (to.exists) to.delete();
  from.move(to);
  posterUri = to.uri;
}

let warned = false;
function warnOnce(error: unknown): void {
  if (warned) return;
  warned = true;
  console.warn('Manta3D: 3D unavailable, showing the plain indicator.', error);
}

export interface MantaCheer {
  readonly n: number;
  readonly big: boolean;
}

const BUBBLES = 12;

/** A one-off burst of bubbles from the manta for a save: they rise, spread and fade. */
function MantaBubbles({ width, height }: { width: number; height: number }) {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', width, height }}>
      {Array.from({ length: BUBBLES }, (_, i) => (
        <MantaBubble key={i} index={i} width={width} height={height} />
      ))}
    </View>
  );
}

function MantaBubble({ index, width, height }: { index: number; width: number; height: number }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withDelay(
      1300 + (index % 4) * 60, // burst as the rising manta peaks
      withTiming(1, { duration: 1100, easing: Easing.out(Easing.cubic) }),
    );
  }, [index, t]);
  const angle = (index / BUBBLES) * Math.PI * 2;
  const size = 6 + (index % 3) * 4;
  const reach = width * (0.28 + (index % 3) * 0.06);
  const style = useAnimatedStyle(() => ({
    opacity: t.value < 0.15 ? t.value / 0.15 : 1 - (t.value - 0.15) / 0.85,
    transform: [
      { translateX: Math.cos(angle) * reach * t.value },
      { translateY: Math.sin(angle) * reach * 0.6 * t.value - height * 0.25 * t.value },
      { scale: 0.4 + 0.8 * t.value },
    ],
  }));
  return (
    <Reanimated.View
      style={[
        {
          position: 'absolute',
          left: width / 2 - size / 2,
          top: height / 2 - size / 2,
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: 1.5,
          borderColor: index % 2 ? '#7cc4ff' : '#ffd36e',
          backgroundColor: index % 2 ? 'rgba(124,196,255,0.25)' : 'rgba(255,211,110,0.35)',
        },
        style,
      ]}
    />
  );
}

export function Manta3D({
  mood,
  level,
  width,
  cheer,
}: {
  mood: MantaMood;
  /** The microphone's eased 0..1 level (listening); ignored otherwise. */
  level?: SharedValue<number> | null;
  width: number;
  /** Bump `n` for a show of joy: a hop (small) or a twirl with a bubble burst (big). */
  cheer?: MantaCheer | null;
}) {
  const reduce = useReducedMotion();
  const runner = useRef<MantaRunner | null>(null);
  const mounted = useRef(true);
  const levelRef = useRef<SharedValue<number> | null>(level ?? null);
  const moodRef = useRef(mood);
  const reduceRef = useRef(reduce);
  const fade = useSharedValue(0);
  const fadeStyle = useAnimatedStyle(() => ({ opacity: fade.value }));
  const posterStyle = useAnimatedStyle(() => ({ opacity: 1 - fade.value }));
  const [poster] = useState(readPoster);
  const [failed, setFailed] = useState(false);
  const [debugIndex, setDebugIndex] = useState<number | null>(null);
  const cheerN = cheer?.n ?? 0;
  const cheerBig = cheer?.big ?? false;
  useEffect(() => {
    if (cheerN > 0) runner.current?.cheer(cheerBig);
  }, [cheerN, cheerBig]);

  // Latest props for the runner, which reads them outside React's render.
  useEffect(() => {
    levelRef.current = level ?? null;
    moodRef.current = mood;
    reduceRef.current = reduce;
    runner.current?.setMood(mood);
    runner.current?.setReduced(reduce);
  }, [level, mood, reduce]);

  useEffect(() => {
    mounted.current = true;
    resetMantaTrace();
    traceManta('mount');
    const sub = AppState.addEventListener('change', (s) =>
      runner.current?.setActive(s === 'active'),
    );
    return () => {
      mounted.current = false;
      sub.remove();
      runner.current?.dispose();
      runner.current = null;
    };
  }, []);

  const onContextCreate = useCallback(
    (gl: unknown) => {
      if (!mounted.current) return;
      const next = createMantaRunner(
        {
          three: THREE,
          loadModel: loadMantaModel,
          raf: (cb) => requestAnimationFrame(cb),
          caf: (id) => cancelAnimationFrame(id),
        },
        {
          gl,
          getLevel: () => levelRef.current?.value ?? 0,
          onFirstFrame: () => {
            traceManta('first frame');
            fadeTo(fade, 1, reduceRef.current ? 0 : 200);
            if (readPoster() === null && runner.current)
              void savePoster(gl, runner.current).catch(() => undefined);
          },
          onFail: (error) => {
            warnOnce(error);
            if (mounted.current) setFailed(true);
          },
        },
      );
      next.setMood(moodRef.current);
      next.setReduced(reduceRef.current);
      next.setActive(AppState.currentState === 'active');
      runner.current = next;
      if (!mounted.current) {
        next.dispose();
        runner.current = null;
      }
    },
    [fade],
  );

  // Debug only: a long-press steps through the seven morphs, one at full weight, then back to live.
  const cycleDebug = (): void => {
    const next =
      debugIndex === null ? 0 : debugIndex + 1 >= MORPH_NAMES.length ? null : debugIndex + 1;
    setDebugIndex(next);
    runner.current?.setDebugMorph(next);
  };

  const height = Math.round(width * MANTA_ASPECT);
  if (failed) return <ListeningIndicator mood={mood} />;

  const layout = glLayout(width, height, PixelRatio.get());
  const surface = (
    <View style={{ width, height, alignItems: 'center', justifyContent: 'center' }}>
      <GLView
        style={{
          width: layout.width,
          height: layout.height,
          transform: [{ scale: layout.scale }],
        }}
        onContextCreate={onContextCreate}
      />
    </View>
  );

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width, alignItems: 'center' }}
    >
      {poster ? (
        <Reanimated.Image
          source={{ uri: poster }}
          style={[
            {
              position: 'absolute',
              top: (height - layout.height) / 2,
              width: layout.width,
              height: layout.height,
              transform: [{ scale: layout.scale }],
            },
            posterStyle,
          ]}
        />
      ) : null}
      {/* The live manta fades in on its first frame, over the saved picture when there is one. */}
      <Reanimated.View style={[{ width, alignItems: 'center' }, fadeStyle]}>
        {/* Just under the belly: the model's lowest point sits ~30% up from the view's bottom. */}
        <View style={{ position: 'absolute', bottom: Math.round(width * 0.08) }}>
          <MantaRipples level={level} listening={mood === 'listening'} width={width} />
        </View>
        {cheer?.big && cheerN > 0 && !reduce ? (
          <MantaBubbles key={cheerN} width={width} height={height} />
        ) : null}
        {__DEV__ ? (
          <Pressable onLongPress={cycleDebug} delayLongPress={500}>
            {surface}
          </Pressable>
        ) : (
          surface
        )}
        {__DEV__ && debugIndex !== null ? (
          <Text variant="caption" tone="muted" style={{ position: 'absolute', top: 0 }}>
            {MORPH_NAMES[debugIndex]}
          </Text>
        ) : null}
      </Reanimated.View>
    </View>
  );
}

/** What shows when 3D cannot: a mic in a soft circle, labelled for screen readers while listening. */
function ListeningIndicator({ mood }: { mood: MantaMood }) {
  const theme = useTheme();
  const { t } = useStrings();
  const listening = mood === 'listening';
  return (
    <View
      accessible={listening}
      accessibilityRole="image"
      accessibilityLabel={listening ? t.askWaves.listening : undefined}
      accessibilityElementsHidden={!listening}
      importantForAccessibility={listening ? 'yes' : 'no-hide-descendants'}
      style={{
        width: 72,
        height: 72,
        borderRadius: 36,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.color.brandSoft,
      }}
    >
      <Ionicons name="mic" size={iconSize.xl} color={theme.color.brand} />
    </View>
  );
}
