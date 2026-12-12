/**
 * The title measurement and optional subtitle every pushed screen opens with. The title
 * stays beside the back arrow in the bar; the body scrolls under that bar and its hairline.
 *
 * One hook, two pieces:
 *
 *   const [collapseRef, collapse] = useCollapsingTitle();
 *   <Screen edges={[]}>                                     // the header owns the top inset
 *     <PlainHeader title={...} trailing={...} collapse={collapse} />   // the pinned bar
 *     <ScrollView ref={collapseRef} scrollEventThrottle={16}>         // or a FlashList
 *       <LargeTitle collapse={collapse} title={...} subtitle={...} /> // first in the body
 *
 * This view measures the range while the optional subtitle scrolls with the body. The
 * offset is read on the UI thread from the scroll view's own events (`useScrollOffset`),
 * so a plain ScrollView or FlashList needs nothing but the ref.
 */
import { useMemo, type ReactNode } from 'react';
import { View, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedRef,
  useAnimatedStyle,
  useScrollOffset,
  useSharedValue,
  type AnimatedRef,
  type SharedValue,
} from 'react-native-reanimated';

import { Row, Text, useTheme } from '@waves/ui';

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
 * Measures the title's scroll range without drawing a second title. An optional subtitle
 * and icon remain below the bar; without one, a one-pixel invisible view keeps onLayout firing.
 */
export function LargeTitle({
  collapse,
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
  const { range } = collapse;
  return (
    <Animated.View
      style={[
        { paddingBottom: theme.spacing.sm },
        padded && { paddingHorizontal: theme.spacing.lg },
        style,
      ]}
      onLayout={(event) => {
        // The body scrolls this far (the title's own top plus its height) before the
        // title is wholly under the bar.
        const { y, height } = event.nativeEvent.layout;
        const next = Math.max(1, Math.round(y + height));
        if (next !== range.value) range.set(next);
      }}
    >
      {subtitle ? (
        <Row style={{ alignItems: 'center', gap: theme.spacing.xs }}>
          {subtitleIcon}
          <Text variant="caption" tone="muted" style={{ fontSize: 13, flexShrink: 1 }}>
            {subtitle}
          </Text>
        </Row>
      ) : (
        <View style={{ height: 1, opacity: 0 }} />
      )}
    </Animated.View>
  );
}

/**
 * The bar's fold measurement for a hairline once the body runs beneath the bar. Without a
 * collapse the title stays put and there is no hairline: a screen with nothing to
 * scroll keeps its title in the bar.
 */
export function useBarFold(collapse: TitleCollapse | undefined) {
  const zero = useSharedValue(0);
  const scrollY = collapse?.scrollY ?? zero;
  const on = collapse !== undefined;
  const rule = useAnimatedStyle(() => ({
    opacity: on ? Math.min(1, Math.max(0, scrollY.value / 8)) : 0,
  }));
  return { rule };
}
