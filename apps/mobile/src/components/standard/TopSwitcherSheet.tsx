/**
 * The top switcher: a sheet that drops DOWN from the header (rounded bottom corners, grab handle at
 * the foot, page dimmed) listing places to switch between, plus one "+ Add" row. Tap a row to
 * switch, tap outside or drag up or press back to close. Used by the Home hero and the company
 * header through SpaceSwitcher; rows come from lib/topSwitcher.
 */

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  Animated,
  Easing,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MODAL_ORIENTATIONS, Text, iconSize, useTheme } from '@waves/ui';

import { useReducedMotion } from '@/lib/reducedMotion';
import { sheetLayout, type SwitcherRow } from '@/lib/topSwitcher';

/** The app's ease-out (lib/anim EASE_OUT), as a core-Animated curve. */
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

export function TopSwitcherRow({
  row,
  leading,
  settingsLabel,
  onPress,
  onSettings,
}: {
  row: SwitcherRow;
  leading: ReactNode;
  settingsLabel: string;
  onPress: () => void;
  onSettings?: () => void;
}) {
  const theme = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginBottom: 4,
        paddingEnd: 10,
        borderRadius: 12,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: row.active ? theme.color.pickedBorder : theme.color.border,
        backgroundColor: row.active ? theme.color.pickedSoft : theme.color.surface,
      }}
    >
      <Pressable
        accessibilityRole="radio"
        accessibilityLabel={row.subtitle ? `${row.title}, ${row.subtitle}` : row.title}
        accessibilityState={{ selected: row.active, checked: row.active }}
        onPress={onPress}
        style={{
          flex: 1,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          minHeight: 52,
          paddingVertical: 6,
          paddingStart: 10,
        }}
      >
        {leading}
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text variant="body" numberOfLines={1} style={{ fontWeight: '700', flexShrink: 1 }}>
              {row.title}
            </Text>
            {row.badge ? (
              <View
                style={{
                  minWidth: 20,
                  paddingHorizontal: 6,
                  paddingVertical: 1,
                  borderRadius: 10,
                  alignItems: 'center',
                  backgroundColor: theme.color.negative,
                }}
              >
                <Text variant="micro" style={{ color: theme.color.onBrand, fontWeight: '700' }}>
                  {row.badge}
                </Text>
              </View>
            ) : null}
          </View>
          {row.subtitle ? (
            <Text variant="caption" tone="muted" numberOfLines={1}>
              {row.subtitle}
            </Text>
          ) : null}
        </View>
      </Pressable>
      {onSettings ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${settingsLabel}, ${row.title}`}
          onPress={onSettings}
          hitSlop={8}
          style={{ padding: 4 }}
        >
          <Ionicons name="settings-outline" size={iconSize.md} color={theme.color.textMuted} />
        </Pressable>
      ) : null}
      {row.active ? (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{
            width: 22,
            height: 22,
            borderRadius: 11,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.color.pickedAccent,
          }}
        >
          <Ionicons name="checkmark" size={iconSize.md} color={theme.color.onPickedAccent} />
        </View>
      ) : null}
    </View>
  );
}

/** The "+ Create …" card at the foot of the list. */
export function TopSwitcherAdd({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        minHeight: 48,
        paddingHorizontal: 10,
      }}
    >
      <View
        style={{
          width: 32,
          height: 32,
          borderRadius: 9,
          backgroundColor: theme.color.brandSoft,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons name="add" size={iconSize.lg} color={theme.color.brand} />
      </View>
      <Text
        variant="body"
        numberOfLines={1}
        style={{ color: theme.color.brand, fontWeight: '700', flexShrink: 1 }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function TopSwitcherSheet({
  visible,
  onClose,
  onClosed,
  closeLabel,
  anchorBottom,
  title,
  subtitle,
  children,
}: {
  /** Window Y of the trigger's bottom edge; the sheet opens under it. Without it, from the screen top. */
  anchorBottom?: number | null;
  visible: boolean;
  onClose: () => void;
  /**
   * Called once the sheet has fully closed and its Modal is gone. Navigate here, never in the
   * same tick as onClose: tearing down the screen that owns a still-presented Modal leaves iOS
   * with an orphaned, invisible modal on top that swallows every tap (the app looks frozen).
   */
  onClosed?: () => void;
  closeLabel: string;
  /** Large title above the rows. */
  title?: string;
  subtitle?: string;
  children: ReactNode;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();
  const [mounted, setMounted] = useState(visible);
  const [progress] = useState(() => new Animated.Value(0));
  const [drag] = useState(() => new Animated.Value(0));
  const closedRef = useRef(onClosed);
  useEffect(() => {
    closedRef.current = onClosed;
  }, [onClosed]);
  if (visible && !mounted) setMounted(true);

  const reduceMotion = useReducedMotion();
  useEffect(() => {
    // Reduced motion: a zero-length timing, so the sheet cuts in and out with the same unmount path.
    if (visible) {
      drag.setValue(0);
      Animated.timing(progress, {
        toValue: 1,
        duration: reduceMotion ? 0 : 220,
        easing: EASE_OUT,
        useNativeDriver: true,
      }).start();
    } else {
      Animated.timing(progress, {
        toValue: 0,
        duration: reduceMotion ? 0 : 180,
        easing: EASE_OUT,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (!finished) return;
        setMounted(false);
        // A frame later the Modal's removal has been committed, so whatever runs next
        // (a navigation that unmounts this sheet's screen) can no longer orphan it.
        requestAnimationFrame(() => closedRef.current?.());
      });
    }
  }, [visible, progress, drag, reduceMotion]);

  // Drag up on the handle to close; a short drag springs back.
  const responder = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderMove: (_, g) => drag.setValue(Math.min(0, g.dy)),
      onPanResponderRelease: (_, g) => {
        if (g.dy < -50 || g.vy < -0.5) onClose();
        else Animated.spring(drag, { toValue: 0, useNativeDriver: true }).start();
      },
    }),
  )[0];

  if (!mounted) return null;
  const { anchored, top, paddingTop, maxHeight } = sheetLayout(
    anchorBottom,
    insets.top,
    screenHeight,
  );
  const translateY = Animated.add(
    progress.interpolate({ inputRange: [0, 1], outputRange: [-(maxHeight + insets.top + 80), 0] }),
    drag,
  );

  return (
    <Modal
      transparent
      statusBarTranslucent
      animationType="none"
      supportedOrientations={MODAL_ORIENTATIONS}
      visible
      onRequestClose={onClose}
    >
      <View style={{ flex: 1 }}>
        {anchored ? (
          // Over the trigger: tapping it (or the header) closes, and it stays undimmed.
          <Pressable
            accessibilityElementsHidden
            importantForAccessibility="no"
            onPress={onClose}
            style={{ position: 'absolute', top: 0, start: 0, end: 0, height: top }}
          />
        ) : null}
        {/* Clips the slide so the sheet emerges from the anchor, not over the header. */}
        <View
          pointerEvents="box-none"
          style={{ position: 'absolute', top, start: 0, end: 0, bottom: 0, overflow: 'hidden' }}
        >
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: 'rgba(0,0,0,0.4)', opacity: progress },
            ]}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={closeLabel}
              onPress={onClose}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
          <Animated.View
            style={{
              transform: [{ translateY }],
              maxHeight,
              paddingTop,
              paddingHorizontal: 16,
              // Hangs from the header: square top (no gap against it), rounded bottom.
              borderBottomLeftRadius: 28,
              borderBottomRightRadius: 28,
              backgroundColor: theme.color.surface,
              ...theme.shadow.lifted,
            }}
          >
            <View
              {...responder.panHandlers}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={{ alignItems: 'center', paddingTop: 6, paddingBottom: 4 }}
            >
              <View
                style={{
                  width: 48,
                  height: 5,
                  borderRadius: 3,
                  backgroundColor: theme.color.border,
                }}
              />
            </View>
            <ScrollView contentContainerStyle={{ paddingBottom: 6 }}>
              {title ? (
                <View style={{ paddingBottom: 6 }}>
                  <Text variant="title" accessibilityRole="header">
                    {title}
                  </Text>
                  {subtitle ? (
                    <Text variant="body" tone="muted">
                      {subtitle}
                    </Text>
                  ) : null}
                </View>
              ) : null}
              <View accessibilityRole="radiogroup">{children}</View>
            </ScrollView>
          </Animated.View>
        </View>
      </View>
    </Modal>
  );
}
