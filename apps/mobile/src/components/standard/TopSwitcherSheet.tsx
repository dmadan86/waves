/**
 * The top switcher: a sheet that drops DOWN from the header (rounded bottom corners, grab handle at
 * the foot, page dimmed) listing places to switch between, plus one "+ Add" row. Tap a row to
 * switch, tap outside or drag up or press back to close. Used by the Home hero and the company
 * header through SpaceSwitcher; rows come from lib/topSwitcher.
 */

import { useEffect, useState, type ReactNode } from 'react';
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
        marginBottom: 6,
        paddingEnd: 12,
        borderRadius: 14,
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
          gap: 12,
          minHeight: 60,
          paddingVertical: 10,
          paddingStart: 12,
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
          style={{ padding: 6 }}
        >
          <Ionicons name="settings-outline" size={iconSize.lg} color={theme.color.textMuted} />
        </Pressable>
      ) : null}
      {row.active ? (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{
            width: 26,
            height: 26,
            borderRadius: 13,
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
        gap: 12,
        minHeight: 60,
        paddingVertical: 10,
        paddingHorizontal: 12,
        borderRadius: 14,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: theme.color.border,
        backgroundColor: theme.color.surface,
      }}
    >
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: 11,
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
      }).start(({ finished }) => finished && setMounted(false));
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
              borderRadius: 28,
              backgroundColor: theme.color.surface,
              ...theme.shadow.lifted,
            }}
          >
            <View
              {...responder.panHandlers}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={{ alignItems: 'center', paddingTop: 8, paddingBottom: 8 }}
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
            <ScrollView contentContainerStyle={{ paddingBottom: 12 }}>
              {title ? (
                <View style={{ paddingBottom: 10 }}>
                  <Text variant="display" accessibilityRole="header">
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
