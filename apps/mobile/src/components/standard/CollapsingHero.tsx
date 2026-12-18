/**
 * A photo hero that folds into a slim bar as its list scrolls, shared by every
 * scenic screen with a scrolling body. The full hero (`children`) fades out and
 * the slim bar (`slim`) fades in over the same photograph while the box shrinks
 * to the bar's height; scrolling back to the top restores it. The offset is read
 * on the UI thread. With reduced motion there is no in-between: it switches at
 * the halfway point.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Image, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  runOnJS,
  useAnimatedProps,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@waves/ui';

import { HOME_HERO_PHOTOS } from '@/components/home/HomeHeroBackground';
import { useHomeHero } from '@/lib/useHomeHero';
import { useReducedMotion } from '@/lib/reducedMotion';
import { useTabBarScrollTracker } from '@/lib/tabBarScroll';
import { collapseProgress, foldOpacity, heroFrame, snapOffset } from './collapseMath';

/** The slim bar's height below the status bar. */
const SLIM_BODY = 56;

/**
 * The list's scroll offset, plus the handler to hand to a Reanimated list. When a
 * drag or fling ends part-way through the fold, `scrollTo` settles the list to
 * full or slim (once per gesture, never per frame). Pass `range` to CollapsingHeader.
 */
/** How far a list can scroll: its content past its own height. */
function maxScroll(event: {
  contentSize: { height: number };
  layoutMeasurement: { height: number };
}): number {
  'worklet';
  return Math.max(0, event.contentSize.height - event.layoutMeasurement.height);
}

export function useCollapsingScroll(scrollTo?: (offset: number, animated: boolean) => void): {
  scrollY: SharedValue<number>;
  range: SharedValue<number>;
  onScroll: ReturnType<typeof useAnimatedScrollHandler>;
} {
  const scrollY = useSharedValue(0);
  const range = useSharedValue(0);
  const reduce = useReducedMotion();
  const trackTabBar = useTabBarScrollTracker();
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.value = event.contentOffset.y;
      runOnJS(trackTabBar)(event.contentOffset.y);
    },
    // A fling carries on after the finger lifts; its momentum end settles it instead.
    onEndDrag: (event) => {
      const to = snapOffset(event.contentOffset.y, range.value, maxScroll(event));
      if (to !== null && Math.abs(event.velocity?.y ?? 0) < 0.1 && scrollTo) {
        runOnJS(scrollTo)(to, !reduce);
      }
    },
    onMomentumEnd: (event) => {
      const to = snapOffset(event.contentOffset.y, range.value, maxScroll(event));
      if (to !== null && scrollTo) runOnJS(scrollTo)(to, !reduce);
    },
  });
  return { scrollY, range, onScroll };
}

export function CollapsingHero({
  scrollY,
  range: rangeValue,
  slim,
  children,
  background,
  locked = false,
  onFullHeight,
}: {
  scrollY: SharedValue<number>;
  /** Written with the fold's length so the list can snap; from useCollapsingScroll. */
  range?: SharedValue<number>;
  /** The slim bar's row (back, tile, name, action). White ink over the photo. */
  slim: ReactNode;
  /** The full hero. */
  children: ReactNode;
  /** The slim bar's scene, bottom-anchored, at the full hero's height. Default: Home's photograph. */
  background?: (box: { width: number; height: number }) => ReactNode;
  /** Hold the full hero (a selection mode lives in it): never folds while true. */
  locked?: boolean;
  /** The full hero's natural height, for the room the list must leave above its rows. */
  onFullHeight?: (height: number) => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { width: windowW } = useWindowDimensions();
  const hero = useHomeHero();
  const [full, setFull] = useState(0);
  const slimH = insets.top + SLIM_BODY;
  const range = Math.max(1, full - slimH);

  // A held hero has nothing to snap to.
  useEffect(() => {
    if (rangeValue) rangeValue.set(locked || full === 0 ? 0 : range);
  }, [rangeValue, locked, full, range]);

  // 0 = full hero, 1 = slim bar.
  const progress = (y: number): number => {
    'worklet';
    return collapseProgress(y, range, { locked, reduce });
  };

  // The box never changes size: it slides up under the status bar instead, and the
  // slim bar slides down by the same amount so it stays put. Layout is untouched.
  const boxStyle = useAnimatedStyle(() =>
    full > 0
      ? {
          height: heroFrame(progress(scrollY.value), full, slimH).height,
          transform: [{ translateY: heroFrame(progress(scrollY.value), full, slimH).translateY }],
        }
      : {},
  );
  const slimShift = useAnimatedStyle(() => ({
    transform: [{ translateY: -heroFrame(progress(scrollY.value), full, slimH).translateY }],
  }));
  // Sequential, never both at once (see foldOpacity).
  const fullStyle = useAnimatedStyle(() => ({
    opacity: foldOpacity(progress(scrollY.value)).full,
  }));
  const slimStyle = useAnimatedStyle(() => ({
    opacity: foldOpacity(progress(scrollY.value)).slim,
  }));
  const fullProps = useAnimatedProps(() => ({
    pointerEvents: progress(scrollY.value) > 0.5 ? ('none' as const) : ('auto' as const),
  }));
  const slimProps = useAnimatedProps(() => ({
    pointerEvents: progress(scrollY.value) > 0.5 ? ('auto' as const) : ('none' as const),
  }));

  const photoScale = Math.max(windowW / 1440, Math.max(full, slimH) / 640);
  const photoW = 1440 * photoScale;
  const photoH = 640 * photoScale;

  return (
    <Animated.View
      style={[
        {
          overflow: 'hidden',
          backgroundColor: theme.color.brand,
          borderBottomLeftRadius: theme.radius.xxl,
          borderBottomRightRadius: theme.radius.xxl,
        },
        boxStyle,
      ]}
    >
      {/* The slim bar's own copy of the photograph, anchored to the bottom like the hero's.
          Always drawn, so the middle of the fold shows the scene rather than bare brand. */}
      <Animated.View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={StyleSheet.absoluteFill}
      >
        {background ? (
          <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: full }}>
            {background({ width: windowW, height: full })}
          </View>
        ) : (
          <Image
            source={HOME_HERO_PHOTOS[hero]}
            accessibilityIgnoresInvertColors
            style={{
              position: 'absolute',
              width: photoW,
              height: photoH,
              left: (windowW - photoW) / 2,
              bottom: 0,
            }}
          />
        )}
        <LinearGradient
          colors={['rgba(8, 12, 32, 0.5)', 'rgba(8, 12, 32, 0.4)']}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      <Animated.View
        animatedProps={fullProps}
        style={fullStyle}
        onLayout={(event) => {
          // The natural height only: the box above clips this, never resizes it.
          const next = Math.round(event.nativeEvent.layout.height);
          if (next > 0 && next !== full) {
            setFull(next);
            onFullHeight?.(next);
          }
        }}
      >
        {children}
      </Animated.View>
      <Animated.View
        animatedProps={slimProps}
        style={[
          {
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: slimH,
            paddingTop: insets.top,
            paddingHorizontal: theme.spacing.lg,
            flexDirection: 'row',
            alignItems: 'center',
          },
          slimStyle,
          slimShift,
        ]}
      >
        {slim}
      </Animated.View>
    </Animated.View>
  );
}

/**
 * The folding header laid over its list, so the fold can never move the list:
 * the list fills the screen and leaves `headerHeight` (full hero + sticky rows)
 * clear above its first row, and only this overlay changes size. Shrinking a
 * header that sat above the list instead resized the list's viewport mid-scroll,
 * the offset shifted, and the header flipped back and forth.
 *
 * `sticky` (tabs, search) stays flush under the hero or the slim bar on the page
 * colour, so rows slide beneath it.
 */
export function CollapsingHeader({
  scrollY,
  range,
  slim,
  hero,
  sticky,
  background,
  locked,
  children,
}: {
  scrollY: SharedValue<number>;
  range?: SharedValue<number>;
  slim: ReactNode;
  hero: ReactNode;
  sticky?: ReactNode;
  background?: (box: { width: number; height: number }) => ReactNode;
  locked?: boolean;
  children: (headerHeight: number) => ReactNode;
}) {
  const theme = useTheme();
  const [full, setFull] = useState(0);
  const [stickyH, setStickyH] = useState(0);
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const slimH = insets.top + SLIM_BODY;
  // The sticky rows ride up with the hero's bottom edge, so they land under the slim bar.
  const stickyShift = useAnimatedStyle(() => ({
    transform: [
      {
        translateY: heroFrame(
          collapseProgress(scrollY.value, Math.max(1, full - slimH), { locked, reduce }),
          full,
          slimH,
        ).translateY,
      },
    ],
  }));
  return (
    <View style={{ flex: 1 }}>
      {children(full + stickyH)}
      <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0 }}>
        <CollapsingHero
          scrollY={scrollY}
          range={range}
          slim={slim}
          background={background}
          locked={locked}
          onFullHeight={setFull}
        >
          {hero}
        </CollapsingHero>
        <Animated.View
          style={[{ backgroundColor: theme.color.bg }, stickyShift]}
          onLayout={(event) => setStickyH(Math.round(event.nativeEvent.layout.height))}
        >
          {sticky}
        </Animated.View>
      </View>
    </View>
  );
}
