/**
 * Is Forecast on? The `forecast` feature flag (default off) or a switch the owner flips on this
 * phone for testing (Profile > Forecast preview, shown only in dev and Preview builds).
 */

import { useEffect, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { useFlagEnabled } from '@/lib/flags';

const SLOT = 'waves.forecast_preview';
let local = false;
let loadedOnce = false;
const listeners = new Set<() => void>();

function emit(): void {
  for (const l of listeners) l();
}

async function loadLocal(): Promise<void> {
  if (loadedOnce) return;
  loadedOnce = true;
  try {
    local = (await AsyncStorage.getItem(SLOT)) === '1';
  } catch {
    local = false;
  }
  emit();
}

export async function setForecastPreview(on: boolean): Promise<void> {
  local = on;
  emit();
  try {
    await AsyncStorage.setItem(SLOT, on ? '1' : '0');
  } catch {
    // The switch still holds until the app closes.
  }
}

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** This phone's own preview switch. */
export function useForecastPreview(): boolean {
  useEffect(() => {
    void loadLocal();
  }, []);
  const on = useSyncExternalStore(
    subscribe,
    () => local,
    () => false,
  );
  // A stored switch counts only where the switch can be shown; a public build follows the flag.
  return on && forecastSwitchVisible(applicationId());
}

export function useForecastEnabled(): boolean {
  const flag = useFlagEnabled('forecast');
  const preview = useForecastPreview();
  return flag || preview;
}

/** Only dev and Preview builds show the switch; the public gets the flag. */
export function forecastSwitchVisible(applicationId: string | null): boolean {
  return __DEV__ || (applicationId?.endsWith('.preview') ?? false);
}

/** This binary's application id, or null when expo-application is absent. */
export function applicationId(): string | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const app = require('expo-application') as { applicationId?: string | null };
    return app.applicationId ?? null;
  } catch {
    return null;
  }
}
