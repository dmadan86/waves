/**
 * "Latest update ready — Restart".
 *
 * Mounted once at the root (lazily, off the cold-start import graph). It does
 * three things:
 *
 *   - **Looks for an update** once the first screen is up, and again whenever
 *     the app comes back to the foreground (at most every half hour), and
 *     follows the native updates state so an update `expo-updates` fetched by
 *     itself at launch is noticed too. See `@/lib/otaUpdate`.
 *   - **Offers the restart** in a small card above the navigation, with a ✕ to
 *     put it away for this session. It waits while a form, an editor, a
 *     sign-in or a payment is on screen (`isCalmRoute`), while another prompt
 *     holds the screen, and while the store-update bar is asking.
 *   - **Puts the person back** after the restart: the screen they were on is
 *     reopened once, if it was saved under two minutes ago and is safe to
 *     replay (`resumeHref`).
 *
 * Unsaved typing is not carried across a restart — which is exactly why the
 * card never appears on a screen where there could be any.
 */

import { useEffect, useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useGlobalSearchParams, usePathname, type Href } from 'expo-router';
import { Animated, AppState, Pressable, View } from 'react-native';

import { InteractionManager } from '@/lib/afterInteractions';

import { directionalIcon, Gradient, iconSize, Row, Text, useTheme } from '@waves/ui';

import { useStrings } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { useBottomClearance } from '@/lib/clearance';
import { knownInitialUrl, readInitialUrl } from '@/lib/initialUrl';
import { useLaunchReady } from '@/lib/launchReady';
import { router, switchTab } from '@/lib/navigation';
import {
  checkForOtaUpdate,
  dismissOtaBanner,
  restartIntoUpdate,
  takeOtaResume,
  useOtaUpdate,
  watchOtaState,
} from '@/lib/otaUpdate';
import { isTabRoot, shouldShowOtaBanner } from '@/lib/otaUpdatePolicy';
import { usePromptQueueClear } from '@/lib/promptQueue';
import { useReducedMotion } from '@/lib/reducedMotion';
import { useStoreUpdate } from '@/lib/storeUpdate';

/** After the first screen settles, before the launch check: startup work goes first. */
const LAUNCH_CHECK_DELAY_MS = 4000;

/** Process-wide: the reloaded app reopens the saved screen once, not on every remount. */
let resumeHandled = false;

export function OtaUpdateBanner() {
  const launchReady = useLaunchReady();
  useOtaChecks(launchReady);
  useOtaResume(launchReady);
  return <Banner />;
}

function useOtaChecks(launchReady: boolean): void {
  useEffect(() => {
    if (!launchReady) return;
    watchOtaState();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const task = InteractionManager.runAfterInteractions(() => {
      timer = setTimeout(() => void checkForOtaUpdate('launch'), LAUNCH_CHECK_DELAY_MS);
    });
    const app = AppState.addEventListener('change', (next) => {
      if (next === 'active') void checkForOtaUpdate('foreground');
    });
    return () => {
      task.cancel();
      if (timer) clearTimeout(timer);
      app.remove();
    };
  }, [launchReady]);
}

function useOtaResume(launchReady: boolean): void {
  const { session, loading } = useAuth();
  const signedIn = Boolean(session) && !loading;

  useEffect(() => {
    if (resumeHandled || !launchReady || !signedIn) return;
    resumeHandled = true;
    let cancelled = false;
    void readInitialUrl()
      .then(() => {
        // Opened by a link: that link is where the person meant to go.
        if (knownInitialUrl()) return null;
        return takeOtaResume();
      })
      .then((href) => {
        if (cancelled || !href) return;
        // A tab is switched to; anything else is pushed over Home, so Back
        // still leads somewhere sensible.
        if (isTabRoot(href)) switchTab(href as Href);
        else router.push(href as Href);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [launchReady, signedIn]);
}

function Banner() {
  const theme = useTheme();
  const { t } = useStrings();
  const pathname = usePathname();
  const params = useGlobalSearchParams();
  const queueClear = usePromptQueueClear();
  const storeUpdate = useStoreUpdate();
  const { pending, dismissed } = useOtaUpdate();
  const bottom = useBottomClearance();
  const reduce = useReducedMotion();
  const [restarting, setRestarting] = useState(false);
  const busy = useRef(false);

  const showing = shouldShowOtaBanner({
    pending,
    dismissed,
    pathname,
    queueClear,
    storeBarShowing: storeUpdate.phase.kind !== 'none',
  });

  const [rise] = useState(() => new Animated.Value(0));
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

  const restart = () => {
    if (busy.current) return;
    busy.current = true;
    setRestarting(true);
    void restartIntoUpdate(pathname, params).then((ok) => {
      // Refused: leave the card up so the person can try again (or just carry on).
      if (!ok) {
        busy.current = false;
        setRestarting(false);
      }
    });
  };

  return (
    <Animated.View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        left: theme.spacing.md,
        right: theme.spacing.md,
        bottom: bottom + theme.spacing.sm,
        zIndex: 10,
        opacity: rise,
        transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }],
      }}
    >
      <View
        accessibilityRole="summary"
        accessibilityLiveRegion="polite"
        style={{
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
            paddingVertical: 10,
            paddingStart: 12,
            paddingEnd: 10,
          }}
        >
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={{
              width: 36,
              height: 36,
              borderRadius: 12,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: theme.color.brandSoft,
            }}
          >
            <Ionicons name="sparkles" size={iconSize.md} color={theme.color.brand} />
          </View>

          <View style={{ flex: 1, minWidth: 0 }}>
            <Text
              numberOfLines={1}
              style={{ fontSize: 15, fontWeight: '700', color: theme.color.text }}
            >
              {t.otaUpdates.bannerTitle}
            </Text>
            <Text numberOfLines={2} style={{ fontSize: 12, color: theme.color.textMuted }}>
              {t.otaUpdates.bannerBody}
            </Text>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.otaUpdates.bannerRestartA11y}
            accessibilityState={{ disabled: restarting, busy: restarting }}
            disabled={restarting}
            onPress={restart}
            hitSlop={6}
            style={({ pressed }) => ({
              opacity: restarting ? 0.6 : pressed ? 0.85 : 1,
              transform: [{ scale: pressed ? 0.97 : 1 }],
            })}
          >
            <Gradient
              colors={theme.gradient.brand}
              radius={theme.radius.pill}
              style={{ paddingStart: 14, paddingEnd: 8, height: 34, justifyContent: 'center' }}
            >
              <Row style={{ alignItems: 'center', gap: 2 }}>
                <Text style={{ fontSize: 13.5, fontWeight: '700', color: theme.color.fixedWhite }}>
                  {t.otaUpdates.bannerRestart}
                </Text>
                <Ionicons
                  name={directionalIcon('chevron-forward')}
                  size={14}
                  color={theme.color.fixedWhite}
                />
              </Row>
            </Gradient>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.otaUpdates.bannerDismiss}
            onPress={dismissOtaBanner}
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
        </Row>
      </View>
    </Animated.View>
  );
}
