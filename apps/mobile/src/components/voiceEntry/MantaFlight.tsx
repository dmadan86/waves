/* eslint-disable react-hooks/immutability -- Reanimated shared values are written by design */
/**
 * One manta for the whole mic screen. Pages draw an empty `MantaSpot` where the manta belongs;
 * `MantaFlight` (one layer above everything) keeps a single WavesCompanion mounted and glides it to
 * the active spot's window rect, so the 3D view never reloads and the manta flows between pages.
 */

import { createContext, useCallback, useContext, useEffect, useRef, type ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';
import Reanimated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { WavesCompanion, type CompanionMood } from '@/components/companion/WavesCompanion';
import type { MantaCheer } from '@/components/companion/Manta3D';
import { MANTA_ASPECT, mantaWidth } from '@/components/companion/mantaTheme';
import { spotTransform, type Rect } from '@/lib/voiceEntry/mantaFlight';
import { useReducedMotion } from '@/lib/reducedMotion';
import type { SharedValue } from 'react-native-reanimated';

export type Spot = 'hero' | 'heard' | 'done';
type Report = (spot: Spot, rect: Rect) => void;
const SpotContext = createContext<Report>(() => {});

/** The largest size the manta is drawn at; smaller spots scale this down (never resize the GL view). */
const BASE_SIZE = 96;
const SPRING = { damping: 16, stiffness: 140, mass: 1 };

/** An empty box the manta will sit on. */
export function MantaSpot({ spot, width }: { spot: Spot; width: number }) {
  const report = useContext(SpotContext);
  const ref = useRef<View>(null);
  const measure = useCallback(() => {
    ref.current?.measureInWindow((x, y, w, h) => {
      if (w > 0) report(spot, { x, y, w, h });
    });
  }, [report, spot]);
  return (
    <View
      ref={ref}
      onLayout={measure}
      pointerEvents="none"
      style={{ width, height: Math.round(width * MANTA_ASPECT) }}
    />
  );
}

export function MantaFlightProvider({
  spot,
  mood,
  level,
  cheer,
  hidden,
  scroll,
  children,
}: {
  spot: Spot;
  mood: CompanionMood;
  level?: SharedValue<number> | null;
  cheer?: MantaCheer | null;
  hidden?: boolean;
  /** The review's scroll offset: the heard and done spots live in it, so the manta scrolls along. */
  scroll: SharedValue<number>;
  children: ReactNode;
}) {
  const reduce = useReducedMotion();
  const { width: winW } = useWindowDimensions();
  const baseW = mantaWidth(BASE_SIZE, winW);
  const base = { w: baseW, h: Math.round(baseW * MANTA_ASPECT) };
  const rects = useRef<Partial<Record<Spot, Rect & { s: number }>>>({});
  const atScroll = useSharedValue(0);
  const follows = useSharedValue(0);
  const active = useRef(spot);
  const origin = useRef({ x: 0, y: 0 });
  const root = useRef<View>(null);
  const landed = useRef(false);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const scale = useSharedValue(1);
  const tilt = useSharedValue(0);
  const opacity = useSharedValue(0);

  const fly = useCallback(
    (rect: Rect & { s: number }) => {
      atScroll.value = rect.s;
      follows.value = active.current === 'hero' ? 0 : 1;
      const to = spotTransform(
        { ...rect, x: rect.x - origin.current.x, y: rect.y - origin.current.y },
        base,
      );
      if (reduce || !landed.current) {
        x.value = to.x;
        y.value = to.y;
        scale.value = to.scale;
        opacity.value = 1;
        landed.current = true;
        return;
      }
      // Lean into the direction of travel, then settle level on arrival.
      const lean = Math.max(-12, Math.min(12, (to.x - x.value) / 12));
      tilt.value = withSequence(withTiming(lean, { duration: 260 }), withSpring(0, SPRING));
      x.value = withSpring(to.x, SPRING);
      y.value = withSpring(to.y, SPRING);
      scale.value = withSpring(to.scale, SPRING);
    },
    // base only changes with the window width.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [reduce, baseW, x, y, scale, tilt, opacity, atScroll, follows],
  );

  const report = useCallback<Report>(
    (at, rect) => {
      const at_ = { ...rect, s: scroll.value };
      rects.current[at] = at_;
      if (at === active.current) fly(at_);
    },
    [fly, scroll],
  );

  useEffect(() => {
    active.current = spot;
    const rect = rects.current[spot];
    if (rect) fly(rect);
  }, [spot, fly]);

  const style = useAnimatedStyle(() => ({
    opacity: hidden ? 0 : opacity.value,
    transform: [
      { translateX: x.value },
      { translateY: y.value + follows.value * (atScroll.value - scroll.value) },
      { rotate: `${tilt.value}deg` },
      { scale: scale.value },
    ],
  }));

  return (
    <SpotContext.Provider value={report}>
      <View
        ref={root}
        style={{ flex: 1 }}
        onLayout={() =>
          root.current?.measureInWindow((ox, oy) => {
            origin.current = { x: ox, y: oy };
          })
        }
      >
        {children}
        <Reanimated.View
          pointerEvents="none"
          style={[{ position: 'absolute', top: 0, left: 0, width: base.w, height: base.h }, style]}
        >
          <WavesCompanion mood={mood} level={level} size={BASE_SIZE} cheer={cheer} />
        </Reanimated.View>
      </View>
    </SpotContext.Provider>
  );
}
