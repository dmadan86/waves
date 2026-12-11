/**
 * The large title every pushed screen opens on, and the fold that tucks it into the
 * header bar as the body scrolls. The plain counterpart of CollapsingHeader: the same
 * progress maths, the same sequential fade and the same reduced-motion switch, on the
 * page colour instead of a photograph.
 *
 * One hook, two pieces:
 *
 *   const [collapseRef, collapse] = useCollapsingTitle();
 *   <Screen edges={[]}>                                     // the header owns the top inset
 *     <PlainHeader title={...} trailing={...} collapse={collapse} />   // the pinned bar
 *     <ScrollView ref={collapseRef} scrollEventThrottle={16}>         // or a FlashList
 *       <LargeTitle collapse={collapse} title={...} subtitle={...} /> // first in the body
 *
 * The large title scrolls with the body (one finger, one motion, nothing resizes), so a
 * list's viewport never changes mid-scroll and a keyboard form behaves as before. The
 * offset is read on the UI thread from the scroll view's own events (`useScrollOffset`),
 * so a plain ScrollView or FlashList needs nothing but the ref.
 */
import { useMemo, type ReactNode } from 'react';
import type { ViewStyle } from 'react-native';
import Animated, {
  useAnimatedRef,
  useAnimatedStyle,
  useScrollOffset,
  useSharedValue,
  type AnimatedRef,
  type SharedValue,
} from 'react-native-reanimated';

import { Row, Text, useTheme } from '@waves/ui';

import { useReducedMotion } from '@/lib/reducedMotion';
import { foldOpacity, titleProgress } from './collapseMath';

/** What the header and the large title share. */
export type TitleCollapse = {
  /** The body's scroll offset, written on the UI thread. */
  scrollY: SharedValue<number>;
  /** How far the body scrolls before the large title is gone: measured by LargeTitle. */
  range: SharedValue<number>;
};

/**
 * `[collapseRef, collapse]`. Attach `collapseRef` to the screen's one vertical scroll view
 * (ScrollView or FlashList); it is also an ordinary ref (`collapseRef.current?.scrollTo(...)`).
 * The ref is kept apart from `collapse` so the object handed to the header and title during
 * render holds no ref (react-hooks/refs).
 */
export function useCollapsingTitle(): [AnimatedRef<any>, TitleCollapse] {
  const ref = useAnimatedRef<any>();
  const scrollY = useScrollOffset(ref);
  const range = useSharedValue(0);
  const collapse = useMemo(() => ({ scrollY, range }), [scrollY, range]);
  return [ref, collapse];
}

/**
 * The screen's title at full size, first thing in its scrolling body. It fades as it
 * passes under the bar (gone by 45% of the fold), where the bar's small title takes
 * over (from 55%).
 */
export function LargeTitle({
  collapse,
  title,
  subtitle,
  subtitleIcon,
  padded = false,
  style,
}: {
  collapse: TitleCollapse;
  title: string;
  /** A muted line under the title. */
  subtitle?: string;
  subtitleIcon?: ReactNode;
  /** Add the 16dp side gutters, for a body that has none of its own. */
  padded?: boolean;
  style?: ViewStyle;
}) {
  const theme = useTheme();
  const reduce = useReducedMotion();
  const { scrollY, range } = collapse;
  const fade = useAnimatedStyle(() => ({
    opacity: foldOpacity(titleProgress(scrollY.value, range.value, reduce)).full,
  }));
  return (
    <Animated.View
      style={[
        { paddingBottom: theme.spacing.sm },
        padded && { paddingHorizontal: theme.spacing.lg },
        style,
        fade,
      ]}
      onLayout={(event) => {
        // The body scrolls this far (the title's own top plus its height) before the
        // title is wholly under the bar.
        const { y, height } = event.nativeEvent.layout;
        const next = Math.max(1, Math.round(y + height));
        if (next !== range.value) range.set(next);
      }}
    >
      <Text
        variant="heading"
        accessibilityRole="header"
        style={{ fontSize: 28, lineHeight: 34, fontWeight: '800' }}
      >
        {title}
      </Text>
      {subtitle ? (
        <Row style={{ alignItems: 'center', gap: theme.spacing.xs }}>
          {subtitleIcon}
          <Text variant="caption" tone="muted" style={{ fontSize: 13, flexShrink: 1 }}>
            {subtitle}
          </Text>
        </Row>
      ) : null}
    </Animated.View>
  );
}

/**
 * The bar's half of the fold: its small title (invisible at rest, in once the large
 * title has gone under) and a hairline once the body runs beneath the bar. Without a
 * collapse the title stays put and there is no hairline: a screen with nothing to
 * scroll keeps its title in the bar.
 */
export function useBarFold(collapse: TitleCollapse | undefined) {
  const reduce = useReducedMotion();
  const zero = useSharedValue(0);
  const scrollY = collapse?.scrollY ?? zero;
  const range = collapse?.range ?? zero;
  const on = collapse !== undefined;
  const title = useAnimatedStyle(() =>
    on ? { opacity: foldOpacity(titleProgress(scrollY.value, range.value, reduce)).slim } : {},
  );
  const rule = useAnimatedStyle(() => ({
    opacity: on ? Math.min(1, Math.max(0, scrollY.value / 8)) : 0,
  }));
  return { title, rule };
}
