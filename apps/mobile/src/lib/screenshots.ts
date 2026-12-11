/**
 * Whether screenshots and screen recordings of the app are allowed.
 *
 * Off by default (owner, 2026-12-11): a money app should not leak balances into
 * the gallery or a screen share. Settings → Security turns it on. Persisted; until
 * the stored value is read the app stays blocked.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useSyncExternalStore } from 'react';

import { usePreventCapture } from './secretScreen';

const KEY = 'waves.allow_screenshots';

let allowed = false;
let loaded = false;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((listener) => listener());

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useScreenshotsAllowed(): { allowed: boolean; toggle: () => void } {
  const value = useSyncExternalStore(subscribe, () => allowed);
  useEffect(() => {
    if (loaded) return;
    loaded = true;
    AsyncStorage.getItem(KEY)
      .then((stored) => {
        if (stored === '1' && !allowed) {
          allowed = true;
          emit();
        }
      })
      .catch(() => {});
  }, []);
  const toggle = useCallback(() => {
    allowed = !allowed;
    emit();
    void AsyncStorage.setItem(KEY, allowed ? '1' : '0').catch(() => {});
  }, []);
  return { allowed: value, toggle };
}

/** Mounted once at the root: blocks capture app-wide unless the user allowed it. */
export function AppCaptureGuard(): null {
  const { allowed: on } = useScreenshotsAllowed();
  usePreventCapture('app', !on);
  return null;
}
