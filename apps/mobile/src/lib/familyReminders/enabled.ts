/**
 * Are Family reminders on? The `family_reminders` feature flag (default off) or a switch the owner
 * flips on this phone for testing (Profile > Reminders preview, shown only in dev and Preview builds).
 */

import { useEffect, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { applicationId, forecastSwitchVisible } from '@/lib/forecast/enabled';
import { useFlagEnabled } from '@/lib/flags';

const SLOT = 'waves.family_reminders_preview';
let local = false;
let loadedOnce = false;
const listeners = new Set<() => void>();

const emit = (): void => {
  for (const l of listeners) l();
};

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

export async function setRemindersPreview(on: boolean): Promise<void> {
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
export function useRemindersPreview(): boolean {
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

export function useFamilyRemindersEnabled(): boolean {
  const flag = useFlagEnabled('family_reminders');
  const preview = useRemindersPreview();
  return flag || preview;
}
