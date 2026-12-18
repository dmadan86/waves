import { memo, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import {
  Animated,
  Keyboard,
  Platform,
  Pressable,
  View,
  type GestureResponderEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useReducedMotion } from '../reducedMotion';
import { useTheme } from '../theme';
import { spacing } from '../tokens';
import { useSingleAction } from '../useSingleAction';
import { Text } from './Text';

export interface PillTabItem {
  key: string;
  label: string;
  /**
   * What a screen reader says instead of `label`, when a bare word is not
   * enough — the Review tab reads its waiting count this way ("Review, 7
   * waiting") while the pill under it still shows the one short word a tab
   * has room for. Falls back to `label` when absent, so every existing item
   * needs no change.
   */
  accessibilityLabel?: string;
  /** Receives the resolved colour so icons match the active/inactive state. */
  icon: (color: string, focused: boolean) => ReactNode;
  /**
   * A small count drawn over the icon. Undefined renders nothing — never a
   * bare dot or a zero — so a caller folds "is there anything waiting" into
   * the same number it passes here rather than this component guessing.
   */
  badge?: number;
}

/**
 * A quick action on the bar: one half of the centre capsule ("+" or the mic),
 * or a round floating button. Optional: without one the bar is a plain row.
 *
 * It can be a press-and-hold control as well as a tap one. Give it `onPressIn`
 * and the action starts the instant the finger lands, which is the only way a
 * hold-to-talk button can work: waiting for a long-press timer costs half a
 * second, and half a second of a spoken sentence is a whole word. `onPress`
 * still fires for a plain tap — and, importantly, for a screen reader's or a
 * keyboard's activation, which produce no touch at all. Both paths must lead
 * somewhere: a hold is a shortcut, never the only way in.
 */
export interface PillTabAction {
  icon: (color: string) => ReactNode;
  /**
   * Activated. For a touch this is the release; for a screen reader or keyboard
   * it is the whole interaction. When `onPressIn` is given, this is *not* called
   * for the gesture that press-in already handled — so a caller may act in both
   * without acting twice.
   */
  onPress: () => void;
  accessibilityLabel: string;
  /** Read after the label by a screen reader — say that holding works too. */
  accessibilityHint?: string;
  /** The finger has landed. Providing this makes the button hold-capable. */
  onPressIn?: () => void;
  /** The finger has lifted, or the gesture was cancelled. */
  onPressOut?: () => void;
  /**
   * How far the finger has travelled from where it landed, in points, while it
   * is still down. What a slide-to-cancel is built from; the direction is the
   * caller's business, since it flips with the writing direction.
   */
  onHoldMove?: (offset: { dx: number; dy: number }) => void;
}

/** The floating button's gap above the bar; lists clear it while it shows. */
export const FAB_GAP = 20;
let fabShown = false;
const fabListeners = new Set<() => void>();
const subscribeFab = (fn: () => void): (() => void) => {
  fabListeners.add(fn);
  return () => fabListeners.delete(fn);
};
/** The app says whether a floating button is up, so lists leave room under it. */
export function setTabBarFab(shown: boolean): void {
  if (fabShown === shown) return;
  fabShown = shown;
  fabListeners.forEach((fn) => fn());
}

/** The floating pill's own height, above its gap and the system inset. */
export const BAR_HEIGHT = 64;

/**
 * How far the pill floats above the system navigation bar. The strip under it
 * (and the margins either side of it) belongs to the screen behind: content
 * scrolls underneath the pill and stays visible and touchable around it.
 */
export const FLOAT_GAP = spacing.md;

/** The pill's margin from each side of the screen. */
const SIDE_MARGIN = spacing.lg;
/** The breath inside the pill's rounded ends, so the first and last icons are not jammed into the curve. */
const PILL_PAD = spacing.sm;

/** The round floating action button's diameter (the company bar's mic and add). */
export const CENTER_SIZE = 56;

/** The filled circle behind the selected destination's icon. */
const ACTIVE_DOT = 46;

/** The centre capsule: "+" on one side of a hairline, the mic on the other. */
const CAPSULE_HEIGHT = 46;
const CAPSULE_HALF = 52;
const CAPSULE_DIVIDER = 22;
/** How far a capsule half's touch reaches up and down: to the pill's own edge, never past it. */
const CAPSULE_SLOP = (BAR_HEIGHT - CAPSULE_HEIGHT) / 2;

/**
 * How much room a screen under the bar has to leave at its foot.
 *
 * The bar is a pill floating `FLOAT_GAP` above the system inset, so a list
 * scrolls *behind* it — and its last row has to be able to come up clear of it.
 * Derived from the pill height, its gap and the system inset — all three move
 * with the phone, which is the half a hardcoded number gets wrong — with a
 * small breath so the last row is not jammed to the pill's top edge.
 *
 * This is what nearly every scrolling screen wants, not just the four tabs: the
 * bar is rendered once at the root over the whole navigation stack (`AppTabBar`),
 * so a pushed group, settings or personal screen carries it too. The exceptions
 * are the routes named in `TAB_BAR_HIDDEN_ROUTES` (`apps/mobile/src/lib/tabBar.ts`)
 * and anything reached without a session, which want `useScreenClearance`.
 */
export function useTabBarClearance(): number {
  const insets = useSafeAreaInsets();
  const fab = useSyncExternalStore(subscribeFab, () => fabShown);
  const keyboardUp = useKeyboardUp();
  // The keyboard covers the bar, so its room would only float a pinned Save over an empty strip.
  if (keyboardUp) return spacing.sm;
  // The pill and the gap it floats on, then a breath (spacing.lg) so the last row ends above it.
  return insets.bottom + FLOAT_GAP + BAR_HEIGHT + spacing.lg + (fab ? CENTER_SIZE + FAB_GAP : 0);
}

/** The height of the strip the bar owns at the foot of the screen, inset included. */
export function useTabBarFrameHeight(): number {
  const insets = useSafeAreaInsets();
  return insets.bottom + FLOAT_GAP + BAR_HEIGHT;
}

function useKeyboardUp(): boolean {
  const [up, setUp] = useState(false);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () =>
      setUp(true),
    );
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () =>
      setUp(false),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return up;
}

/**
 * How much room a scrolling screen that is NOT under the app's own bottom bar
 * has to leave at its foot.
 *
 * One place decides which screens those are: `TAB_BAR_HIDDEN_ROUTES` in
 * `apps/mobile/src/lib/tabBar.ts`, the set of route names the bar hides itself
 * on — plus anything reached without a session, which the same module handles.
 * Go and read that set; do not trust a list written here. It is edited every
 * time a screen is added, so a copy in this comment would be stale within a
 * release, and a stale copy is worse than none: it reads as authority. If the
 * route is not in the set, the bar is over the screen and it wants
 * `useTabBarClearance` instead. (For the shape of it: the full-screen camera and
 * the add-an-expense sheet are in the set today; a pushed group, settings or
 * personal screen is not.)
 *
 * Being *pushed* is not the test, and reading it that way is what left the plan
 * screen's last day under the bar: the bar lives at the root and stays on top of
 * pushed screens too. The one thing this reserves is the system navigation bar
 * (gesture pill or the three buttons), which sits *over* the content because the
 * app draws edge-to-edge — a fixed `paddingBottom` cannot know its height, so
 * the last row ends up under the system UI. Pass a larger `base` on a screen
 * with a floating action or a pinned footer.
 *
 * Not only screens: anything whose last row is the last thing above the system
 * bar asks the same question and must get the same answer — a bottom sheet's
 * foot (`Sheet`), and a pinned action bar that carries the inset itself so its
 * fill reaches the screen edge instead of floating on a strip of page colour.
 * The arithmetic is trivial, which is exactly why it had been written out by
 * hand in three other places; there is one of it now.
 *
 * `Sheet` is the interesting case, and the reason it is *this* helper and not
 * `useTabBarClearance`: a sheet drawn in a `Modal` gets its own native window
 * above everything the app has drawn, bottom bar included, so the only thing
 * under it is the system's own bar. A sheet drawn inside the page instead — the
 * expense forms' `SheetOverlay` — is painted *under* that bar and has to clear
 * it as well; the app answers that one with `useBottomClearance`, which picks
 * between these two hooks by asking whether the bar is showing on this route.
 */
export function useScreenClearance(base: number = spacing.xxxl): number {
  const insets = useSafeAreaInsets();
  const keyboardUp = useKeyboardUp();
  // The keyboard covers the system bar and the screen's foot: only a breath above it is needed.
  if (keyboardUp) return spacing.sm;
  return insets.bottom + base;
}

/**
 * The bottom navigation: a rounded pill floating above the content, with side
 * margins and a gap above the system navigation bar, so the screen scrolls on
 * underneath it. Destinations are icons only — each still carries its label
 * for a screen reader — and the selected one sits on a filled circle in the
 * brand's soft tint with its icon in the brand colour; the rest are muted.
 *
 * `addAction` and `centerAction`, when given, make the high-contrast capsule
 * in the middle of the pill: "+" at its start, a hairline, the mic at its end.
 * The destinations split around it, the extra one (an odd count) at the start.
 *
 * Everything is laid out inside the pill, which is inside the frame: nothing is
 * painted outside its parent, so every pixel that looks tappable is.
 *
 * `animated` gives the pressed target a small dip under the finger. It defaults
 * off so the bar is still unless a caller opts in — the tabs layout passes the
 * app's motion preference, so reduce-motion keeps the plain switch.
 */
export function PillTabBar({
  items,
  activeKey,
  onSelect,
  animated = false,
  centerAction,
  addAction,
  renderItem,
  renderCenterAction,
  backgroundOverlay,
}: {
  items: readonly PillTabItem[];
  activeKey: string;
  onSelect: (key: string) => void;
  animated?: boolean;
  /** The mic: the end half of the centre capsule. */
  centerAction?: PillTabAction;
  /** The "+": the start half of the centre capsule. */
  addAction?: PillTabAction;
  /** App-owned motion stays outside the shared kit and its dependencies. */
  renderItem?: (content: ReactNode, index: number) => ReactNode;
  renderCenterAction?: (content: ReactNode) => ReactNode;
  backgroundOverlay?: ReactNode;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const hasCapsule = centerAction != null || addAction != null;
  const middle = hasCapsule ? Math.ceil(items.length / 2) : items.length;
  const left = items.slice(0, middle);
  const right = items.slice(middle);

  const renderTab = (item: PillTabItem): ReactNode => {
    const content = (
      <TabItem
        key={item.key}
        item={item}
        focused={item.key === activeKey}
        animated={animated}
        onSelect={onSelect}
      />
    );
    return renderItem ? (
      <View key={item.key} style={{ flex: 1, height: '100%', justifyContent: 'center' }}>
        {renderItem(content, items.indexOf(item))}
      </View>
    ) : (
      content
    );
  };

  const capsule = hasCapsule ? <Capsule add={addAction} mic={centerAction} key="capsule" /> : null;

  return (
    <View
      // Only the pill answers; the margins and the gap around it belong to the
      // screen behind, which keeps scrolling and taking taps there.
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        height: BAR_HEIGHT + FLOAT_GAP + insets.bottom,
      }}
    >
      <View
        accessibilityRole="tablist"
        style={{
          position: 'absolute',
          left: SIDE_MARGIN,
          right: SIDE_MARGIN,
          bottom: insets.bottom + FLOAT_GAP,
          height: BAR_HEIGHT,
          borderRadius: BAR_HEIGHT / 2,
          paddingHorizontal: PILL_PAD,
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: theme.color.surface,
          borderWidth: 1,
          borderColor: theme.color.border,
          // Lifted off the page so it reads as floating over the content.
          shadowColor: '#000000',
          shadowOpacity: theme.scheme === 'dark' ? 0.45 : 0.14,
          shadowRadius: 18,
          shadowOffset: { width: 0, height: 8 },
          elevation: 10,
        }}
      >
        {backgroundOverlay ? (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              borderRadius: BAR_HEIGHT / 2,
              overflow: 'hidden',
            }}
          >
            {backgroundOverlay}
          </View>
        ) : null}
        {left.map(renderTab)}
        {capsule ? (renderCenterAction ? renderCenterAction(capsule) : capsule) : null}
        {right.map(renderTab)}
      </View>
    </View>
  );
}

/**
 * How far outside the button the finger may wander before React Native calls
 * the press off. Generous, because a hold-capable button is *meant* to be slid
 * across: the caller's own cancel threshold should be what ends the gesture, not
 * Pressability's, and a press RN cancels delivers no `onPress` to balance the
 * `onPressIn` that opened it.
 */
const HOLD_RETENTION = { top: 140, bottom: 140, left: 200, right: 200 };

/**
 * The press wiring every action button shares: a tap, or — when the action has
 * `onPressIn` — a hold that starts the moment the finger lands.
 */
function useActionPress(action: PillTabAction) {
  const holdable = action.onPressIn != null;
  // Where the finger landed, so a move can be reported as a distance rather
  // than a screen coordinate. Null between gestures.
  const origin = useRef<{ x: number; y: number } | null>(null);
  // A touch gesture acted on press-in, so the `onPress` closing that same
  // gesture must not act again. It is consumed by the press it belongs to; a
  // gesture React Native cancels delivers no press at all, so it is dropped on
  // the way out too — a beat later, because Pressability fires `onPressOut`
  // immediately before `onPress` in the same tick, and clearing it inline would
  // let that press straight through.
  const handled = useRef(false);
  // The tap path only. A hold acts on press-in and is deliberately untouched:
  // it is one continuous gesture, not a repeat, and it has its own bookkeeping
  // in `handled` above.
  const tap = useSingleAction(action.onPress);

  return {
    accessibilityRole: 'button' as const,
    accessibilityLabel: action.accessibilityLabel,
    accessibilityHint: action.accessibilityHint,
    onPress: () => {
      if (handled.current) {
        handled.current = false;
        return;
      }
      tap?.();
    },
    onPressIn: (event: GestureResponderEvent) => {
      const press = action.onPressIn;
      if (!press) return;
      handled.current = true;
      origin.current = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY };
      press();
    },
    onPressOut: () => {
      origin.current = null;
      const release = action.onPressOut;
      if (!release) return;
      release();
      setTimeout(() => {
        handled.current = false;
      }, 0);
    },
    // A raw touch handler rather than the responder callbacks: Pressability
    // owns the responder here, and anything we passed for it would be
    // overwritten by the handlers Pressable spreads on after ours.
    onTouchMove: (event: GestureResponderEvent) => {
      const from = origin.current;
      const move = action.onHoldMove;
      if (!from || !move) return;
      move({
        dx: event.nativeEvent.pageX - from.x,
        dy: event.nativeEvent.pageY - from.y,
      });
    },
    pressRetentionOffset: holdable ? HOLD_RETENTION : undefined,
  };
}

/** A round floating action — the company bar's mic and add buttons. */
export const CenterButton = memo(function CenterButton({ action }: { action: PillTabAction }) {
  const theme = useTheme();
  const press = useActionPress(action);
  return (
    <Pressable
      {...press}
      style={({ pressed }) => ({
        width: CENTER_SIZE,
        height: CENTER_SIZE,
        borderRadius: CENTER_SIZE / 2,
        alignItems: 'center',
        justifyContent: 'center',
        // One flat brand blue (the primary button colour, the same in light and
        // dark) with a soft blue glow under it; no gradient.
        backgroundColor: pressed ? theme.color.buttonPrimaryPressed : theme.color.buttonPrimary,
        shadowColor: theme.color.buttonPrimary,
        shadowOpacity: 0.35,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 6 },
        elevation: 8,
      })}
    >
      {action.icon(theme.color.onButtonPrimary)}
    </Pressable>
  );
});

/**
 * The centre capsule: the text ink as its fill (near-black in light, near-white
 * in dark), so it is the highest-contrast thing on the bar in either theme, and
 * the icons and the faint hairline in the pill's own surface colour. Each half
 * is its own button.
 */
const Capsule = memo(function Capsule({ add, mic }: { add?: PillTabAction; mic?: PillTabAction }) {
  const theme = useTheme();
  const ink = theme.color.surface;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        height: CAPSULE_HEIGHT,
        borderRadius: CAPSULE_HEIGHT / 2,
        backgroundColor: theme.color.text,
        marginHorizontal: spacing.xs,
      }}
    >
      {add ? <CapsuleHalf action={add} ink={ink} side="start" lone={!mic} /> : null}
      {add && mic ? (
        <View
          pointerEvents="none"
          style={{
            width: 1,
            height: CAPSULE_DIVIDER,
            backgroundColor: ink,
            opacity: 0.35,
          }}
        />
      ) : null}
      {mic ? <CapsuleHalf action={mic} ink={ink} side="end" lone={!add} /> : null}
    </View>
  );
});

function CapsuleHalf({
  action,
  ink,
  side,
  lone,
}: {
  action: PillTabAction;
  ink: string;
  side: 'start' | 'end';
  lone: boolean;
}) {
  const press = useActionPress(action);
  const round = CAPSULE_HEIGHT / 2;
  return (
    <Pressable
      {...press}
      // Up and down to the pill's edge — inside the pill, so the slop is live.
      hitSlop={{ top: CAPSULE_SLOP, bottom: CAPSULE_SLOP }}
      style={({ pressed }) => ({
        width: CAPSULE_HALF,
        height: CAPSULE_HEIGHT,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.6 : 1,
        borderTopStartRadius: side === 'start' || lone ? round : 0,
        borderBottomStartRadius: side === 'start' || lone ? round : 0,
        borderTopEndRadius: side === 'end' || lone ? round : 0,
        borderBottomEndRadius: side === 'end' || lone ? round : 0,
      })}
    >
      {action.icon(ink)}
    </Pressable>
  );
}

const TabItem = memo(function TabItem({
  item,
  focused,
  animated: animatedProp,
  onSelect,
}: {
  item: PillTabItem;
  focused: boolean;
  animated: boolean;
  onSelect: (key: string) => void;
}) {
  const theme = useTheme();
  const animated = animatedProp && !useReducedMotion();

  // Core Animated on the native driver: the press scale is a transform the UI
  // thread owns, so it never waits on JavaScript. Kept out of the UI package's
  // dependencies on purpose — the one bit of motion the shared kit needs.
  const scale = useRef(new Animated.Value(1)).current;

  const press = (to: number): void => {
    // The active tab does nothing on tap, so it gives no press feedback either.
    if (!animated || focused) return;
    Animated.spring(scale, {
      toValue: to,
      damping: 18,
      stiffness: 280,
      mass: 0.5,
      useNativeDriver: true,
    }).start();
  };

  const ink = focused ? theme.color.brand : theme.color.textMuted;

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={item.accessibilityLabel ?? item.label}
      onPress={() => {
        onSelect(item.key);
      }}
      onPressIn={() => press(0.9)}
      onPressOut={() => press(1)}
      // The whole column of the pill is the target, not just the circle.
      style={{ flex: 1, height: '100%', alignItems: 'center', justifyContent: 'center' }}
    >
      <Animated.View
        style={{
          width: ACTIVE_DOT,
          height: ACTIVE_DOT,
          borderRadius: ACTIVE_DOT / 2,
          alignItems: 'center',
          justifyContent: 'center',
          // Selection is the filled circle and the icon's colour, never its size or position.
          backgroundColor: focused ? theme.color.brandSoft : 'transparent',
          transform: [{ scale }],
        }}
      >
        {item.icon(ink, focused)}
        {/* At the icon's trailing top corner, ringed in the pill's surface so it
            separates from the circle behind it. Never rendered at zero — `badge`
            is `undefined` then, not `0`. `end`, not `right`: in Arabic the
            trailing corner is the left one. */}
        {item.badge ? (
          <View
            style={{
              position: 'absolute',
              top: 4,
              end: 2,
              minWidth: 16,
              height: 16,
              borderRadius: 8,
              paddingHorizontal: 3,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: theme.color.negative,
              borderWidth: 1.5,
              borderColor: theme.color.surface,
            }}
          >
            <Text
              variant="micro"
              maxFontSizeMultiplier={BADGE_MAX_SCALE}
              style={{
                color: theme.color.onButtonPrimary,
                fontSize: 9,
                lineHeight: 11,
                fontWeight: '800',
              }}
            >
              {item.badge > 99 ? '99+' : String(item.badge)}
            </Text>
          </View>
        ) : null}
      </Animated.View>
    </Pressable>
  );
});

/** The badge count grows with the system text size up to here; past it, it would burst its dot. */
const BADGE_MAX_SCALE = 1.3;
