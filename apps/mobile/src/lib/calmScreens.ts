/**
 * The calm assistant-style screens (Today, Ask Waves, Group expenses), behind the
 * `calm_screens` tester flag.
 *
 * Two things must both be true for the new screens to draw: the server flag is on for this
 * person (the console's allowlist, see `lib/flags`), and the person has not switched them off
 * here. The switch is a local preference, on by default the first time somebody is assigned,
 * so flipping it restores today's screens at once: no restart and no route change, because
 * every screen reads the same hook and swaps what it renders in place.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useSyncExternalStore } from 'react';

import { useFlagEnabled } from './flags';

export const CALM_FLAG = 'calm_screens';
export const CALM_PREF_KEY = 'waves.calm_screens';

/** No stored value means "never chose", which is on; only an explicit off turns it off. */
export function preferenceFrom(stored: string | null): boolean {
  return stored !== '0';
}

/** The one rule: tester flag AND the person's own switch. */
export function calmActive(flagOn: boolean, preferenceOn: boolean): boolean {
  return flagOn && preferenceOn;
}

let preferred = true;
let loaded = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function usePreference(): boolean {
  const value = useSyncExternalStore(subscribe, () => preferred);
  useEffect(() => {
    if (loaded) return;
    loaded = true;
    AsyncStorage.getItem(CALM_PREF_KEY)
      .then((stored) => {
        const next = preferenceFrom(stored);
        if (next !== preferred) {
          preferred = next;
          emit();
        }
      })
      .catch(() => {});
  }, []);
  return value;
}

/** True when this screen should draw its new calm version. Every screen uses this one hook. */
export function useCalmScreens(): boolean {
  const flagOn = useFlagEnabled(CALM_FLAG);
  return calmActive(flagOn, usePreference());
}

/** The Settings row: `available` only for assigned testers; `enabled` is their own switch. */
export function useCalmScreensSwitch(): {
  available: boolean;
  enabled: boolean;
  set: (value: boolean) => void;
} {
  const available = useFlagEnabled(CALM_FLAG);
  const enabled = usePreference();
  const set = useCallback((value: boolean) => {
    preferred = value;
    emit();
    void AsyncStorage.setItem(CALM_PREF_KEY, value ? '1' : '0').catch(() => {});
  }, []);
  return { available, enabled, set };
}

/** Test seam: forget the in-memory preference. */
export function resetCalmPreferenceForTests(): void {
  preferred = true;
  loaded = false;
}
