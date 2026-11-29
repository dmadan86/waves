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

import { sheetLayout, type SwitcherRow } from '@/lib/topSwitcher';
import { useStrings } from '@/i18n';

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
  const { t } = useStrings();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={row.title}
        accessibilityState={{ selected: row.active }}
        onPress={onPress}
        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }}
      >
        {leading}
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text numberOfLines={1} style={{ fontWeight: '700', flexShrink: 1 }}>
              {row.title}
            </Text>
            {row.active ? (
              <View
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 1,
                  borderRadius: 10,
                  backgroundColor: theme.color.brand,
                }}
              >
                <Text variant="micro" style={{ color: '#fff', fontWeight: '700' }}>
                  {t.spaces.activeTag}
                </Text>
              </View>
            ) : null}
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
                <Text variant="micro" style={{ color: '#fff', fontWeight: '700' }}>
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
          style={{ padding: 8 }}
        >
          <Ionicons name="settings-outline" size={iconSize.lg} color={theme.color.text} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** The "+ Add …" row at the foot of the list. */
export function TopSwitcherAdd({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }}
    >
      <View
        style={{
          width: 44,
          height: 44,
          borderRadius: 22,
          borderWidth: 1.5,
          borderColor: theme.color.brand,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons name="add" size={iconSize.lg} color={theme.color.brand} />
      </View>
      <Text style={{ color: theme.color.brand, fontWeight: '700', flexShrink: 1 }}>{label}</Text>
    </Pressable>
  );
}

export function TopSwitcherSheet({
  visible,
  onClose,
  closeLabel,
  anchorBottom,
  children,
}: {
  /** Window Y of the trigger's bottom edge; the sheet opens under it. Without it, from the screen top. */
  anchorBottom?: number | null;
  visible: boolean;
  onClose: () => void;
  closeLabel: string;
  children: ReactNode;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();
  const [mounted, setMounted] = useState(visible);
  const [progress] = useState(() => new Animated.Value(0));
  const [drag] = useState(() => new Animated.Value(0));
  if (visible && !mounted) setMounted(true);

  useEffect(() => {
    if (visible) {
      drag.setValue(0);
      Animated.timing(progress, { toValue: 1, duration: 220, useNativeDriver: true }).start();
    } else {
      Animated.timing(progress, { toValue: 0, duration: 180, useNativeDriver: true }).start(
        ({ finished }) => finished && setMounted(false),
      );
    }
  }, [visible, progress, drag]);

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
              borderBottomLeftRadius: 28,
              borderBottomRightRadius: 28,
              backgroundColor: theme.color.surface,
            }}
          >
            <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 4 }}>
              {children}
            </ScrollView>
            <View
              {...responder.panHandlers}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={{ alignItems: 'center', paddingVertical: 14 }}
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
          </Animated.View>
        </View>
      </View>
    </Modal>
  );
}
