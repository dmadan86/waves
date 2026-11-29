/**
 * A photo hero that folds into a slim bar as its list scrolls, shared by every
 * scenic screen with a scrolling body. The full hero (`children`) fades out and
 * the slim bar (`slim`) fades in over the same photograph while the box shrinks
 * to the bar's height; scrolling back to the top restores it. The offset is read
 * on the UI thread. With reduced motion there is no in-between: it switches at
 * the halfway point.
 */
import { useState, type ReactNode } from 'react';
import { Image, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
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

/** The slim bar's height below the status bar. */
const SLIM_BODY = 56;

/** The list's scroll offset, plus the handler to hand to a Reanimated list. */
export function useCollapsingScroll(): {
  scrollY: SharedValue<number>;
  onScroll: ReturnType<typeof useAnimatedScrollHandler>;
} {
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((event) => {
    scrollY.value = event.contentOffset.y;
  });
  return { scrollY, onScroll };
}

export function CollapsingHero({
  scrollY,
  slim,
  children,
  background,
  locked = false,
}: {
  scrollY: SharedValue<number>;
  /** The slim bar's row (back, tile, name, action). White ink over the photo. */
  slim: ReactNode;
  /** The full hero. */
  children: ReactNode;
  /** The slim bar's scene, bottom-anchored, at the full hero's height. Default: Home's photograph. */
  background?: (box: { width: number; height: number }) => ReactNode;
  /** Hold the full hero (a selection mode lives in it): never folds while true. */
  locked?: boolean;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { width: windowW } = useWindowDimensions();
  const hero = useHomeHero();
  const [full, setFull] = useState(0);
  const slimH = insets.top + SLIM_BODY;
  const range = Math.max(1, full - slimH);

  // 0 = full hero, 1 = slim bar.
  const progress = (y: number): number => {
    'worklet';
    if (locked) return 0;
    const p = interpolate(y, [0, range], [0, 1], Extrapolation.CLAMP);
    return reduce ? (p > 0.5 ? 1 : 0) : p;
  };

  const boxStyle = useAnimatedStyle(() =>
    full > 0 ? { height: interpolate(progress(scrollY.value), [0, 1], [full, slimH]) } : {},
  );
  const fullStyle = useAnimatedStyle(() => ({ opacity: 1 - progress(scrollY.value) }));
  const slimStyle = useAnimatedStyle(() => ({ opacity: progress(scrollY.value) }));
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
      {/* The slim bar's own copy of the photograph, anchored to the bottom like the hero's. */}
      <Animated.View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[StyleSheet.absoluteFill, slimStyle]}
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
          if (next > 0 && next !== full) setFull(next);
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
        ]}
      >
        {slim}
      </Animated.View>
    </Animated.View>
  );
}
