/**
 * The app's haptic vocabulary: five calls, each tied to a meaning, fired from the
 * shared components so a screen gets the touch feedback without asking for it.
 *
 *   hapticSelect   a value changed: chip, segment, picker row
 *   hapticLight    a small physical tap: mic press-in, Undo, a swipe passing its commit point
 *   hapticSuccess  something finished: saved, paid, bought
 *   hapticWarning  something was refused or is destructive
 *   hapticToggle   a switch moved
 *
 * Never on scroll or plain navigation, and at most one per gesture.
 *
 * `expo-haptics` is a native module, so it is loaded once inside a try, and a
 * build or platform without it (the web, a test) simply stays quiet. Nothing here
 * throws or waits; a haptic is a garnish. Reduce Motion does not mute these: they
 * are a separate OS setting, which the system already honours itself.
 */

import { Platform } from 'react-native';

interface HapticsModule {
  selectionAsync: () => Promise<void>;
  notificationAsync: (type: unknown) => Promise<void>;
  impactAsync: (style: unknown) => Promise<void>;
  NotificationFeedbackType: { Success: unknown; Warning: unknown };
  ImpactFeedbackStyle: { Light: unknown };
}

let cached: HapticsModule | null | undefined;

/** Reads the native module. Replaceable so a test can stand in for it. */
let loadModule: () => unknown = () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('expo-haptics');

function load(): HapticsModule | null {
  if (cached !== undefined) return cached;
  if (Platform.OS === 'web') {
    cached = null;
    return cached;
  }
  try {
    const mod = loadModule() as Partial<HapticsModule>;
    cached =
      typeof mod.selectionAsync === 'function' &&
      typeof mod.notificationAsync === 'function' &&
      typeof mod.impactAsync === 'function' &&
      mod.NotificationFeedbackType &&
      mod.ImpactFeedbackStyle
        ? (mod as HapticsModule)
        : null;
  } catch {
    cached = null;
  }
  return cached;
}

function run(play: (haptics: HapticsModule) => Promise<void>): void {
  try {
    const haptics = load();
    if (haptics) void play(haptics).catch(() => undefined);
  } catch {
    // Never reaches the caller.
  }
}

export function hapticSelect(): void {
  run((h) => h.selectionAsync());
}

export function hapticSuccess(): void {
  run((h) => h.notificationAsync(h.NotificationFeedbackType.Success));
}

export function hapticWarning(): void {
  run((h) => h.notificationAsync(h.NotificationFeedbackType.Warning));
}

export function hapticLight(): void {
  run((h) => h.impactAsync(h.ImpactFeedbackStyle.Light));
}

/** A switch moved. The same light tap on both sides; the platform adds nothing finer. */
export function hapticToggle(): void {
  hapticLight();
}

/** Test seam: forget the loaded module, and optionally supply a stand-in for it. */
export function resetHapticsForTest(loader?: () => unknown): void {
  cached = undefined;
  if (loader) loadModule = loader;
}
