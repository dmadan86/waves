/**
 * The update bar: a compact card just above the navigation that says a new
 * version is ready, and carries the whole update from there — the Waves mark in
 * its ring (`UpdateRing`), the title and one line, one pill.
 *
 *   - **Update** — Play's own "Update available" sheet on Android, the App Store
 *     page on iOS. A small ✕ puts this version away.
 *   - **Downloading** — Play downloads in the background and the app stays
 *     usable; the ring around the mark fills as it goes.
 *   - **Restart** — downloaded, and the moment is the person's: Play installs
 *     and the app comes back on the new version.
 *
 * Mounted with the navigation (`AppTabBar`), so it is there on every screen
 * the bar is, and gone where the bar is. It stands aside while any popup holds
 * the screen — the prompt queue's rule that only one thing asks at a time.
 */

import { useEffect, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Animated, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Gradient, Row, Text, useTheme } from '@waves/ui';

import { UpdateRing } from '@/components/UpdateRing';
import { useStrings } from '@/i18n';
import { usePromptQueueClear } from '@/lib/promptQueue';
import { useReducedMotion } from '@/lib/reducedMotion';
import { useStoreUpdate } from '@/lib/storeUpdate';

/** The navigation bar's own height (`PillTabBar`), which this card sits on. */
const NAV_HEIGHT = 60;
/** How far the raised mic button stands above the bar; the card clears it. */
const MIC_RISE = 28;

export function UpdateBar() {
  const theme = useTheme();
  const { t } = useStrings();
  const insets = useSafeAreaInsets();
  const clear = usePromptQueueClear();
  const { phase, update, restart, dismiss } = useStoreUpdate();
  const showing = phase.kind !== 'none' && clear;

  // Rises into place rather than appearing: the one bit of ceremony an update
  // is worth.
  const [rise] = useState(() => new Animated.Value(0));
  const reduce = useReducedMotion();
  useEffect(() => {
    if (reduce) {
      rise.setValue(showing ? 1 : 0);
      return;
    }
    Animated.spring(rise, {
      toValue: showing ? 1 : 0,
      useNativeDriver: true,
      damping: 22,
      stiffness: 220,
      mass: 0.9,
    }).start();
  }, [rise, showing, reduce]);

  if (!showing) return null;

  const progress = phase.kind === 'downloading' ? phase.progress : null;
  const subtitle =
    phase.kind === 'ready'
      ? t.storeUpdate.ready
      : phase.kind === 'downloading'
        ? t.storeUpdate.downloading
        : t.storeUpdate.available;
  // While downloading, the pill counts the percent.
  const action =
    phase.kind === 'ready'
      ? t.storeUpdate.restart
      : phase.kind === 'downloading'
        ? progress === null
          ? t.storeUpdate.downloadingAction
          : `${Math.round(progress * 100)}%`
        : t.misc.update;
  const onAction = phase.kind === 'ready' ? restart : phase.kind === 'available' ? update : null;

  return (
    <Animated.View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        left: theme.spacing.md,
        right: theme.spacing.md,
        bottom: insets.bottom + NAV_HEIGHT + MIC_RISE + theme.spacing.xs,
        opacity: rise,
        transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }],
      }}
    >
      <View
        accessibilityRole="summary"
        accessibilityLiveRegion="polite"
        style={{
          overflow: 'hidden',
          borderRadius: theme.radius.xl,
          backgroundColor: theme.color.surface,
          borderWidth: 1,
          borderColor: theme.color.border,
          ...theme.shadow.lifted,
        }}
      >
        <Row
          style={{
            alignItems: 'center',
            gap: theme.spacing.sm,
            paddingVertical: 8,
            paddingStart: 10,
            paddingEnd: 10,
          }}
        >
          <UpdateRing phase={phase} />

          <View style={{ flex: 1, minWidth: 0 }}>
            <Text
              numberOfLines={1}
              style={{ fontSize: 15, fontWeight: '700', color: theme.color.text }}
            >
              {phase.kind === 'ready' ? t.storeUpdate.readyTitle : t.misc.updateWaves}
            </Text>
            <Text numberOfLines={1} style={{ fontSize: 12, color: theme.color.textMuted }}>
              {subtitle}
            </Text>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={action}
            accessibilityState={{ disabled: !onAction, busy: phase.kind === 'downloading' }}
            disabled={!onAction}
            onPress={onAction ?? undefined}
            style={({ pressed }) => ({
              opacity: pressed ? 0.85 : 1,
              transform: [{ scale: pressed ? 0.97 : 1 }],
            })}
          >
            {onAction ? (
              <Gradient
                colors={theme.gradient.brand}
                radius={theme.radius.pill}
                style={{ paddingStart: 14, paddingEnd: 8, height: 34, justifyContent: 'center' }}
              >
                <Row style={{ alignItems: 'center', gap: 2 }}>
                  <Text
                    style={{ fontSize: 13.5, fontWeight: '700', color: theme.color.fixedWhite }}
                  >
                    {action}
                  </Text>
                  <Ionicons name="chevron-forward" size={14} color={theme.color.fixedWhite} />
                </Row>
              </Gradient>
            ) : (
              <View
                style={{
                  paddingHorizontal: 14,
                  height: 34,
                  justifyContent: 'center',
                  borderRadius: theme.radius.sm,
                  backgroundColor: theme.color.brandSoft,
                }}
              >
                <Text style={{ fontSize: 13.5, fontWeight: '700', color: theme.color.brand }}>
                  {action}
                </Text>
              </View>
            )}
          </Pressable>

          {phase.kind === 'available' ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.storeUpdate.notNow}
              onPress={dismiss}
              hitSlop={10}
              style={({ pressed }) => ({
                width: 26,
                height: 26,
                borderRadius: 13,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: theme.color.surfaceMuted,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <Ionicons name="close" size={15} color={theme.color.textMuted} />
            </Pressable>
          ) : null}
        </Row>
      </View>
    </Animated.View>
  );
}
