/**
 * The animated splash: the bridge between the OS splash and the app.
 *
 * Two splashes back to back, and the seam between them is invisible. The
 * native one (`app.json`'s `expo-splash-screen`, plus the static finished mark
 * from `plugins/withAnimatedSplashMark.js` on Android 12+) shows from the first
 * frame of the process. When the JS is up this component mounts, hides the
 * native splash, and paints the same flat `SPLASH_BG` with the same finished
 * mark on top, so nothing changes at the handoff. There is no gradient or wash:
 * one flat colour in both halves.
 *
 * Then it plays ONE shimmer (a soft diagonal band of light through the W,
 * `SWEEP_MS`), holds a beat, and fades out over the app, which is already
 * mounted underneath. Never longer than needed: if the app is ready the
 * moment the sweep ends, the splash goes.
 *
 * Reduce motion: the static mark, then the fade.
 *
 * Native only. On web there is no native splash to hand off from, so it
 * renders nothing.
 *
 * To rebrand: `SPLASH_BG` here and `backgroundColor` in `app.json` are the
 * same colour and must move together. To change the mark itself, edit
 * `assets/brand/wave-mark.json` and re-run `infra/art/render-splash-mark.py`.
 */
import { useCallback, useEffect, useState } from 'react';
import * as SplashScreen from 'expo-splash-screen';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { useLaunchReady } from '@/lib/launchReady';
import { startupMark } from '@/lib/startupMarks';
import { useReducedMotion } from '@/lib/reducedMotion';
import { WaveMark } from '@/components/WaveMark';
import { SWEEP_MS } from '@/lib/waveMarkSweep';

/** The field. Kept identical to `expo-splash-screen`'s `backgroundColor` in
    `app.json`: the native splash is this same flat colour and this one is
    painted over it, so any difference shows as a flash at the handoff. */
export const SPLASH_BG = '#0A66C2';

/** The mark's drawn width, the same as the native vector's (a test pins it). */
export const MARK_WIDTH = 140;

/** The mark rests white for this long after the sweep, then the splash fades. */
const HOLD_MS = 150;
const FADE_MS = 200;
/** The W's slight scale-up as the splash fades. */
const FADE_SCALE = 1.04;
/** Android 12+ shows the finished mark natively; elsewhere the native half is a bare field and the mark eases in. */
const NATIVE_SHOWS_MARK =
  Platform.OS === 'android' && typeof Platform.Version === 'number' && Platform.Version >= 31;
const MARK_IN_MS = 150;
/** The longest the splash waits on a screen that has not said it is ready. */
const MAX_WAIT_MS = 2000;

/**
 * The launch splash's final frame, static: the `SPLASH_BG` field with the
 * finished mark in the middle, same size and place as `AnimatedSplash`. The
 * privacy cover and the lock hand-off use it so a locked launch reads as one
 * splash, never a second, different screen. The native splash is this colour
 * in light and dark alike.
 */
export function SplashField() {
  const progress = useSharedValue(1);
  return (
    <View
      pointerEvents="none"
      accessible={false}
      style={[
        StyleSheet.absoluteFill,
        { backgroundColor: SPLASH_BG, alignItems: 'center', justifyContent: 'center' },
      ]}
    >
      <WaveMark size={MARK_WIDTH} progress={progress} />
    </View>
  );
}

export function AnimatedSplash() {
  const [done, setDone] = useState(false);
  const [swept, setSwept] = useState(false);
  // A screen that never says it is ready must not trap the launch: past this the splash goes anyway.
  const [waitedEnough, setWaitedEnough] = useState(false);
  const reduceMotion = useReducedMotion();
  const appReady = useLaunchReady();

  const fieldOpacity = useSharedValue(1);
  const markScale = useSharedValue(1);
  const markOpacity = useSharedValue(NATIVE_SHOWS_MARK ? 1 : 0);
  // 0 = band before the mark, 1 = band past it (also the static, at-rest mark).
  const sweep = useSharedValue(0);

  const finish = useCallback(() => setDone(true), []);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    let cancelled = false;
    const waitTimer = setTimeout(() => setWaitedEnough(true), MAX_WAIT_MS);

    const begin = () => {
      if (cancelled) return;
      if (!NATIVE_SHOWS_MARK) markOpacity.value = withTiming(1, { duration: MARK_IN_MS });
      if (reduceMotion) {
        sweep.value = 1;
        setSwept(true);
        return;
      }
      sweep.value = withTiming(1, { duration: SWEEP_MS, easing: Easing.linear }, (finished) => {
        'worklet';
        if (finished) runOnJS(setSwept)(true);
      });
    };
    // Nothing starts until the native splash is off the screen, or the sweep plays to an empty room.
    SplashScreen.hideAsync().then(begin, begin);

    return () => {
      cancelled = true;
      clearTimeout(waitTimer);
      cancelAnimation(sweep);
    };
  }, [reduceMotion, sweep, markOpacity]);

  // Leave once the sweep has played and the app underneath is ready (or the cap passes).
  const leaving = (appReady && swept) || waitedEnough;

  useEffect(() => {
    if (!leaving || Platform.OS === 'web') return;
    startupMark('splashLift');
    let raf = 0;
    let guard: ReturnType<typeof setTimeout> | undefined;
    // `appReady` means the first real screen has rendered under this overlay.
    // The hold lets it paint, and two frames confirm it before the fade starts,
    // so the splash never lifts onto a blank frame.
    const hold = setTimeout(() => {
      raf = requestAnimationFrame(() => {
        raf = requestAnimationFrame(() => {
          // Armed here, not earlier: a busy JS thread must not unmount the overlay before the fade runs.
          guard = setTimeout(finish, FADE_MS + 600);
          const out = Easing.out(Easing.cubic);
          if (!reduceMotion)
            markScale.value = withTiming(FADE_SCALE, { duration: FADE_MS, easing: out });
          fieldOpacity.value = withTiming(0, { duration: FADE_MS, easing: out }, (finished) => {
            'worklet';
            if (finished) runOnJS(finish)();
          });
        });
      });
    }, HOLD_MS);
    // A cancelled animation never calls back, and a zero-opacity field would eat every touch (guard, above).
    return () => {
      clearTimeout(hold);
      if (guard) clearTimeout(guard);
      cancelAnimationFrame(raf);
      cancelAnimation(fieldOpacity);
      cancelAnimation(markScale);
    };
  }, [leaving, finish, fieldOpacity, markScale, reduceMotion]);

  const fieldStyle = useAnimatedStyle(() => ({ opacity: fieldOpacity.value }));
  const markStyle = useAnimatedStyle(() => ({
    opacity: markOpacity.value,
    transform: [{ scale: markScale.value }],
  }));

  if (done || Platform.OS === 'web') return null;

  return (
    <Animated.View
      // Eats touches while it is up, so a tap never reaches the app underneath mid-fade.
      pointerEvents="auto"
      style={[StyleSheet.absoluteFill, fieldStyle]}
    >
      <View
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: SPLASH_BG, alignItems: 'center', justifyContent: 'center' },
        ]}
      >
        {/* Decorative: the app's name is announced by the app. */}
        <Animated.View accessible={false} style={markStyle}>
          <WaveMark size={MARK_WIDTH} progress={sweep} />
        </Animated.View>
      </View>
    </Animated.View>
  );
}
