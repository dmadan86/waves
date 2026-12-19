/**
 * The scenic screen shell Home wears, shared by every screen that opens on the
 * same hero: a photograph behind a fixed header row, a glass card riding up
 * over its foot, and the body scrolling underneath.
 *
 *   background  the scene (drawn inside the card's blur target)
 *   header      the row's content, drawn twice: white over the photo, then in
 *               theme ink once the page has scrolled (the layers cross-fade)
 *   card        the glass card; handed the blur target for Android
 *   children    the scrolling body, in the padded column under the card
 *
 * The scroll view must stay an `Animated.ScrollView`: the offset drives the
 * fade natively, and a plain ScrollView crashes on scroll.
 */
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { FlashList } from '@shopify/flash-list';
import { BlurTargetView } from 'expo-blur';
import {
  Animated,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Row, useTabBarClearance, useTheme } from '@waves/ui';

import { useHeroStatusBar } from '@/components/ScenicScreenHero';
import { useTabBarScrollTracker } from '@/lib/tabBarScroll';

/** How far down the card the scene reaches before it has faded into the page. */
const SCENE_INTO_CARD = 0.72;
const HERO_WHITE = '#FFFFFF';

/** The list a `list` screen draws: it must be animated, or the native scroll event cannot reach it. */
export const AnimatedFlashList = Animated.createAnimatedComponent(FlashList) as typeof FlashList;

export function ScenicScreen({
  background,
  header,
  card,
  children,
  refreshControl,
  bodyStyle,
  list,
  compact = false,
  keyboardShouldPersistTaps = 'handled',
}: {
  background: (geometry: {
    height: number;
    photoHeight: number;
    scrimHeight: number;
    pageColor: string;
  }) => ReactNode;
  /** The row's content. `solid` is the scrolled (theme ink) copy. */
  header: (ink: string, solid: boolean) => ReactNode;
  card: (blurTarget: RefObject<View | null>) => ReactNode;
  children?: ReactNode;
  refreshControl?: React.ReactElement<any>;
  bodyStyle?: ViewStyle;
  /**
   * For screens whose body is a virtualised list that cannot sit inside a
   * ScrollView: draw the list yourself, wire `onScroll` to it, and put `top`
   * (the header's room, then the card) at the head of its content. Replaces
   * `children` and the built-in ScrollView.
   */
  list?: (parts: {
    // An `Animated.event`: hand it to `AnimatedFlashList` (never a plain list).
    onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
    top: ReactNode;
    keyboardShouldPersistTaps: 'always' | 'never' | 'handled';
  }) => ReactNode;
  /** No card is drawn (a tab that owns its own scrolling): the header stays solid. */
  compact?: boolean;
  keyboardShouldPersistTaps?: 'always' | 'never' | 'handled';
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const clearance = useTabBarClearance();
  const sceneRef = useRef<View>(null);
  const [headerHeight, setHeaderHeight] = useState(insets.top + 56);
  const [greetingHeight, setGreetingHeight] = useState(46);
  const [cardHeight, setCardHeight] = useState(280);
  const sceneHeight = headerHeight + (compact ? 0 : cardHeight * SCENE_INTO_CARD);
  const [scrollY] = useState(() => new Animated.Value(0));
  // Tucks the bottom bar on the way down, brings it back on the way up (`tabBarScroll`).
  const trackTabBar = useTabBarScrollTracker();
  const onScrollTabBar = (event: NativeSyntheticEvent<NativeScrollEvent>): void =>
    trackTabBar(event.nativeEvent.contentOffset.y);
  const [headerOpaque, setHeaderOpaque] = useState(false);
  // Which header copy takes touches. It swaps halfway through the 24px fade,
  // where both copies are clearly visible, so the copy that gets touches is never
  // one iOS treats as invisible: not at the edge of the fade, and not during the
  // short delay before the JS listener sees the scroll.
  const [solidTouch, setSolidTouch] = useState(false);
  const fade = (from: number, to: number) =>
    scrollY.interpolate({ inputRange: [0, 24], outputRange: [from, to], extrapolate: 'clamp' });
  const headerOpacity = fade(0, 1);
  const sceneShift = scrollY.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -1],
    extrapolateLeft: 'clamp',
  });
  // On an iOS pull-to-refresh the content moves down past the top. The scene
  // used to stay put, so a band of bare page opened between the photograph and
  // the card for as long as the spinner showed. It now stretches from its top
  // edge by exactly the pull, so the photo stays joined to the card.
  const sceneStretch = scrollY.interpolate({
    inputRange: [-Math.max(sceneHeight, 1), 0],
    outputRange: [2, 1],
    extrapolate: 'clamp',
  });
  const heroInkOpacity = fade(1, 0);
  const solidInkOpacity = fade(0, 1);
  useEffect(() => {
    const listener = scrollY.addListener(({ value }) => {
      setHeaderOpaque(value >= 24);
      setSolidTouch(value >= 12);
    });
    return () => scrollY.removeListener(listener);
  }, [scrollY]);
  // Reset only when the mode changes. Screens pass `list` as an inline function,
  // so depending on it re-ran this on every render and snapped the header back
  // to see-through mid-scroll.
  const listMode = list !== undefined;
  useEffect(() => {
    if (listMode) scrollY.setValue(compact ? 24 : 0);
  }, [listMode, compact, scrollY]);
  useHeroStatusBar(headerOpaque && theme.scheme !== 'dark' ? 'dark' : 'light');

  const rowStyle = { alignItems: 'center', gap: theme.spacing.md } as const;

  return (
    <View style={{ flex: 1 }}>
      {/* The scene scrolls away with the page: it moves up exactly as far as the
          content does (never down on an overscroll). */}
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: sceneHeight,
          transformOrigin: 'top',
          transform: [{ translateY: sceneShift }, { scale: sceneStretch }],
        }}
      >
        <BlurTargetView
          ref={sceneRef}
          pointerEvents="none"
          style={{ position: 'absolute', top: 0, left: 0, right: 0, height: sceneHeight }}
        >
          {background({
            height: sceneHeight,
            photoHeight: Math.min(220, Math.max(180, headerHeight + 20)),
            scrimHeight: insets.top + theme.spacing.sm + greetingHeight,
            pageColor: theme.color.bg,
          })}
        </BlurTargetView>
      </Animated.View>
      {list ? (
        list({
          onScroll: Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
            useNativeDriver: true,
            listener: onScrollTabBar,
          }) as unknown as (event: NativeSyntheticEvent<NativeScrollEvent>) => void,
          top: (
            <>
              <View style={{ height: headerHeight }} />
              {compact ? null : (
                <View style={{ paddingHorizontal: theme.spacing.lg }}>
                  <View onLayout={(event) => setCardHeight(event.nativeEvent.layout.height)}>
                    {card(sceneRef)}
                  </View>
                </View>
              )}
            </>
          ),
          keyboardShouldPersistTaps,
        })
      ) : (
        <Animated.ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingBottom: clearance }}
          showsVerticalScrollIndicator={false}
          onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
            useNativeDriver: true,
            listener: onScrollTabBar,
          })}
          scrollEventThrottle={16}
          refreshControl={refreshControl}
          keyboardShouldPersistTaps={keyboardShouldPersistTaps}
        >
          {/* Room for the fixed header row; the card sits right under it. */}
          <View style={{ height: headerHeight }} />
          <View
            style={{ paddingHorizontal: theme.spacing.lg, gap: theme.spacing.xs, ...bodyStyle }}
          >
            <View onLayout={(event) => setCardHeight(event.nativeEvent.layout.height)}>
              {card(sceneRef)}
            </View>
            {children}
          </View>
        </Animated.ScrollView>
      )}
      <View
        onLayout={(event) => setHeaderHeight(event.nativeEvent.layout.height)}
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          zIndex: 1,
          elevation: 4,
          paddingTop: insets.top + theme.spacing.xs,
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: theme.spacing.xs,
        }}
      >
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: -insets.top,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: theme.color.bg,
            opacity: headerOpacity,
            borderBottomWidth: 1,
            borderBottomColor: theme.color.border,
          }}
        />
        <View>
          {/* Only the copy that can be seen takes touches. iOS hit-testing skips a
              view whose opacity is under 0.01, so after a scroll the faded hero copy
              got no taps and the header stopped responding. See `solidTouch`. */}
          <Animated.View
            pointerEvents={solidTouch ? 'none' : 'auto'}
            style={{ opacity: heroInkOpacity }}
          >
            <Row
              onLayout={(event) => setGreetingHeight(event.nativeEvent.layout.height)}
              style={rowStyle}
            >
              {header(HERO_WHITE, false)}
            </Row>
          </Animated.View>
          <Animated.View
            pointerEvents={solidTouch ? 'auto' : 'none'}
            style={{ position: 'absolute', top: 0, left: 0, right: 0, opacity: solidInkOpacity }}
          >
            <Row style={rowStyle}>{header(theme.color.text, true)}</Row>
          </Animated.View>
        </View>
      </View>
    </View>
  );
}
