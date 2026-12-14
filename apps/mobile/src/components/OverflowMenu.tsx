/**
 * The header's overflow menu — the three-dot dropdown, WhatsApp-style.
 *
 * A translucent scrim over the app catches the tap-away, and a small rounded
 * card grows out of the top-right corner — the ⋮ it opened from — with a short
 * list of destinations. Each row dismisses the menu and then routes, so the
 * menu is never left open behind the screen it opened.
 *
 * The open is the motion WhatsApp uses: the card scales up from ~0.9 anchored at
 * its top-right corner (`transformOrigin`) while it fades, so it reads as
 * unfolding from the button rather than a whole panel blinking on. The scrim
 * only fades. The card is held mounted through the close by a local latch, so
 * the same motion plays in reverse on dismiss instead of the card vanishing the
 * instant `visible` flips — `Modal`'s own `animationType` would unmount its
 * children too soon for an exit to be seen. Reduced motion keeps the fade and
 * drops the scale.
 */

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { type Href } from 'expo-router';
import {
  I18nManager,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  iconSize,
  Text,
  Toggle,
  useTheme,
  MODAL_ORIENTATIONS,
  createOverlayCloseGuard,
} from '@waves/ui';

import { type MenuAnchor } from '@/components/SortMenu';
import { useStrings } from '@/i18n';
import { router } from '@/lib/navigation';
import { useReducedMotion } from '@/lib/reducedMotion';
import { placeOverflowMenu } from '@/lib/overflowMenuPlacement';
import { overflowMenuHeight } from '@/lib/personalLayoutRules';

/** The corner-grow timings: a touch longer to open than to close, the usual
    asymmetry that makes an entrance feel arriving and a dismiss feel prompt. */
const OPEN_MS = 180;
const CLOSE_MS = 130;
/** How small the card starts — a grow from the corner, not a pop from nothing. */
const START_SCALE = 0.9;
/** Room kept free under the menu when it runs long. */
const MENU_FOOT = 24;
/** The card's narrowest width, so a clamped card never runs past the start edge. */
const CARD_MIN_WIDTH = 248;

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export interface OverflowMenuItem {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  /** Short context shown under the label. */
  subtitle?: string;
  /** Where the row goes. Omit when the row runs an action instead (`onPress`). */
  route?: Href;
  /** An in-app action instead of a route — e.g. replaying the tour. Takes
      precedence over `route`; the menu still closes first. */
  onPress?: () => void;
  // Optional grouping key. A divider is drawn between two consecutive items
  // whose `section` differs; items with no `section` never draw one, so a menu
  // that omits it stays a flat, undivided list.
  section?: string;
  // A destructive row (Delete) paints its icon and label in the negative colour,
  // the WhatsApp/Vipps convention that a delete reads red before it is tapped.
  tone?: 'default' | 'danger';
  /** Greyed and inert; `hint` says why, under the label. */
  disabled?: boolean;
  hint?: string;
  /** A switch row: a tap flips it and the menu stays open (no route / onPress). */
  toggle?: { value: boolean; onChange: (next: boolean) => void };
}

/** An optional block above the rows: who you are (avatar + name), tappable to `route`. */
export interface OverflowMenuHeader {
  name: string;
  avatar: ReactNode;
  route?: Href;
}

export function OverflowMenu({
  visible,
  onClose,
  items,
  header,
  anchor = null,
}: {
  visible: boolean;
  onClose: () => void;
  items: readonly OverflowMenuItem[];
  header?: OverflowMenuHeader;
  /** The ⋮ it opened from (window coordinates). Set: the card drops below it, or
      opens above when there is no room; null keeps the header's top-right corner. */
  anchor?: MenuAnchor | null;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  const { t } = useStrings();
  const reduceMotion = useReducedMotion();

  // The latch: stays mounted from the moment `visible` goes true until the close
  // motion has finished playing, so the card animates out rather than blinking
  // away. `progress` drives both the scrim's opacity and the card's scale+fade;
  // 1 is fully open, 0 fully closed.
  const [mounted, setMounted] = useState(visible);
  const [contentHeight, setContentHeight] = useState(0);
  const progress = useSharedValue(visible ? 1 : 0);

  // Mount the moment we open — a state adjustment on a prop change, done in
  // render rather than an effect (the effect below only drives the animation, so
  // it never calls setState synchronously in its body).
  if (visible && !mounted) setMounted(true);

  const [closeGuard] = useState(createOverlayCloseGuard);
  useLayoutEffect(() => {
    closeGuard.request(visible);
    return () => closeGuard.cancel();
  }, [closeGuard, visible]);
  useEffect(() => {
    const current = closeGuard.begin();
    const finish = () => {
      if (closeGuard.canClose(current)) setMounted(false);
    };
    const timer = !visible && mounted ? setTimeout(finish, CLOSE_MS + 300) : undefined;
    if (visible) {
      // `progress` drives the scrim and card opacity, so it always fades at full
      // duration — a fade is the accessible way to appear, not the motion reduced
      // motion is there to spare. What reduced motion drops is the corner-grow
      // scale, gated below in `cardStyle`.
      progress.set(withTiming(1, { duration: OPEN_MS, easing: Easing.out(Easing.cubic) }));
    } else if (mounted) {
      // Play the close, then drop the modal — the runOnJS hop is what lets the
      // exit be seen before the tree unmounts.
      progress.set(
        withTiming(0, { duration: CLOSE_MS, easing: Easing.in(Easing.cubic) }, (finished) => {
          if (finished) runOnJS(finish)();
        }),
      );
    }
    return () => {
      closeGuard.cancel();
      clearTimeout(timer);
      cancelAnimation(progress);
    };
  }, [visible, mounted, progress, closeGuard]);

  const rtl = I18nManager.isRTL;
  // Text wraps on narrow Android screens; a one-line-per-row estimate leaves
  // the last item clipped when a menu contains several long labels.
  const estimate =
    contentHeight ||
    items.reduce((height, item) => height + (item.subtitle ? 64 : 52), 2 * theme.spacing.xs);
  // Below the control, flipped above when there is no room below, and clamped
  // inside the screen and the safe area (src/lib/overflowMenuPlacement.ts).
  const placement = placeOverflowMenu({
    anchor,
    window: { width: windowWidth, height: windowHeight },
    insets: { top: insets.top, bottom: insets.bottom },
    gap: theme.spacing.xs,
    margin: theme.spacing.md,
    foot: MENU_FOOT,
    estimate,
    cardWidth: CARD_MIN_WIDTH,
    rtl,
    headerEnd: theme.spacing.xl,
  });
  const above = placement.above;
  const room = placement.room;
  const place = anchor
    ? {
        ...(above ? { bottom: placement.bottom } : { top: placement.top }),
        end: placement.end,
      }
    : { top: placement.top, right: placement.end };
  const scrimStyle = useAnimatedStyle(() => ({ opacity: progress.get() }));
  const cardStyle = useAnimatedStyle(() => ({
    opacity: progress.get(),
    transform: [{ scale: reduceMotion ? 1 : START_SCALE + (1 - START_SCALE) * progress.get() }],
  }));

  // The tapped row runs once the menu has left the screen, not on the tap. On
  // iOS this Modal is a presented view controller: a confirm opened while it is
  // still closing is presented on top of it and dismissed along with it, which
  // left "Delete?" never shown and the screen no longer answering a tap.
  const pending = useRef<OverflowMenuItem | null>(null);
  const activate = (item: OverflowMenuItem): void => {
    pending.current = item;
    onClose();
  };
  useEffect(() => {
    if (mounted) return;
    const item = pending.current;
    pending.current = null;
    if (item?.onPress) item.onPress();
    else if (item?.route) router.push(item.route);
  }, [mounted]);

  if (!mounted) return null;

  return (
    <Modal
      supportedOrientations={MODAL_ORIENTATIONS}
      visible={mounted}
      transparent
      animationType="none"
      onRequestClose={onClose}
    >
      {/* The scrim: a full-screen catcher so a tap anywhere off the card closes
          the menu. Kept barely tinted — the point is to dismiss, not to dim. It
          carries a label so a screen reader announces "Close" rather than a bare
          unnamed button covering the whole screen. Its own fade rides `progress`
          rather than the Modal's, so scrim and card open and close together. */}
      <View style={{ flex: 1 }}>
        {/* A sibling of the card, not its parent: a Pressable is one accessible
            element on iOS and would swallow the rows inside it from VoiceOver. */}
        <AnimatedPressable
          onPress={onClose}
          style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.12)' }, scrimStyle]}
          accessibilityRole="button"
          accessibilityLabel={t.common.close}
        />
        <Animated.View
          // Marks the dropdown as the modal layer so a screen reader confines
          // itself to the menu while it is open, instead of reading the screen
          // behind the scrim.
          accessibilityViewIsModal
          // Dropped from the top-right, clear of the status bar and roughly
          // where the header's three-dot sits. The shadow and the radius live on
          // this outer layer; the inner one clips the rows so a pressed row's
          // highlight follows the rounded corner instead of poking a square
          // through it (`overflow: 'hidden'` would eat the shadow if they shared
          // a layer, so they do not).
          //
          // `transformOrigin` top-right pins the scale to the corner nearest the
          // ⋮, so the card unfolds from the button rather than growing about its
          // own middle.
          style={[
            {
              position: 'absolute',
              ...place,
              minWidth: CARD_MIN_WIDTH,
              maxWidth: windowWidth - 2 * theme.spacing.md,
              borderRadius: theme.radius.lg,
              transformOrigin: `${above ? 'bottom' : 'top'} ${rtl ? 'left' : 'right'}`,
              ...theme.shadow.lifted,
            },
            cardStyle,
          ]}
        >
          <View
            style={{
              borderRadius: theme.radius.lg,
              borderWidth: 1,
              borderColor: theme.color.border,
              backgroundColor: theme.color.surface,
              paddingVertical: theme.spacing.xs,
              overflow: 'hidden',
            }}
          >
            {/* A long menu (every month of a ledger) scrolls inside the card,
                capped to the room below it; a short one never scrolls. */}
            <ScrollView
              nestedScrollEnabled
              style={{
                height: overflowMenuHeight(contentHeight, room, estimate),
                flexShrink: 1,
              }}
              bounces={false}
              showsVerticalScrollIndicator={contentHeight > room}
              onContentSizeChange={(_width, height) => setContentHeight(height)}
            >
              {header && (
                <Pressable
                  disabled={!header.route}
                  onPress={() =>
                    activate({ icon: 'person', label: header.name, route: header.route })
                  }
                  accessibilityRole={header.route ? 'button' : undefined}
                  accessibilityLabel={header.name}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: theme.spacing.md,
                    paddingHorizontal: theme.spacing.lg,
                    paddingVertical: theme.spacing.md,
                  }}
                >
                  {header.avatar}
                  <Text
                    variant="body"
                    numberOfLines={2}
                    style={{ flexShrink: 1, fontWeight: '700' }}
                  >
                    {header.name}
                  </Text>
                </Pressable>
              )}
              {items.map((item, index) => {
                // A divider sits at a section boundary only: both this row and the
                // one above it name a section, and the two differ. That rules out
                // a divider before the first row (no row above) and any menu that
                // leaves `section` unset, which stays flat.
                const previous = items[index - 1];
                const dividerAbove =
                  previous !== undefined &&
                  previous.section !== undefined &&
                  item.section !== undefined &&
                  previous.section !== item.section;
                return (
                  <View key={item.label}>
                    {dividerAbove && (
                      <View
                        style={{
                          height: StyleSheet.hairlineWidth,
                          backgroundColor: theme.color.border,
                          marginVertical: theme.spacing.xs,
                        }}
                      />
                    )}
                    <Pressable
                      onPress={() =>
                        item.toggle ? item.toggle.onChange(!item.toggle.value) : activate(item)
                      }
                      disabled={item.disabled}
                      accessibilityRole={item.toggle ? 'switch' : 'menuitem'}
                      accessibilityState={{
                        disabled: !!item.disabled,
                        checked: item.toggle?.value,
                      }}
                      accessibilityLabel={[item.label, item.subtitle, item.hint]
                        .filter(Boolean)
                        .join(', ')}
                      style={({ pressed }) => ({
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: theme.spacing.md,
                        // A 48dp floor rather than trusting the padding+text sum to
                        // clear it — a menu row is a primary tap target.
                        minHeight: 48,
                        paddingHorizontal: theme.spacing.lg,
                        paddingVertical: item.subtitle ? theme.spacing.xs : theme.spacing.md,
                        backgroundColor: pressed ? theme.color.surfaceMuted : 'transparent',
                        opacity: item.disabled ? 0.45 : 1,
                      })}
                    >
                      <Ionicons
                        name={item.icon}
                        size={iconSize.lg}
                        color={
                          item.tone === 'danger' ? theme.color.negative : theme.color.textMuted
                        }
                      />
                      <View style={{ flex: 1 }}>
                        <Text
                          variant="body"
                          numberOfLines={1}
                          tone={item.tone === 'danger' ? 'negative' : undefined}
                        >
                          {item.label}
                        </Text>
                        {item.subtitle ? (
                          // Delete/Leave/Archive explain their consequence here: it must be read whole.
                          <Text variant="micro" tone="muted" numberOfLines={4}>
                            {item.subtitle}
                          </Text>
                        ) : null}
                        {item.hint ? (
                          <Text variant="micro" tone="muted">
                            {item.hint}
                          </Text>
                        ) : null}
                      </View>
                      {item.toggle ? (
                        // The row owns the tap; the switch only shows the state.
                        <View pointerEvents="none">
                          <Toggle
                            value={item.toggle.value}
                            onValueChange={item.toggle.onChange}
                            accessibilityLabel={item.label}
                          />
                        </View>
                      ) : null}
                    </Pressable>
                  </View>
                );
              })}
            </ScrollView>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}
