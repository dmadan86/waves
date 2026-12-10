/**
 * "Help improve Ask": whether Ask Waves questions are logged (masked) so more
 * of them can be answered on the phone. On by default; stored on this phone
 * only. One module-level store, so the privacy switch and the chat read the
 * same value without a remount.
 */

import { useCallback, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const ASK_LOG_SETTING_KEY = 'waves.askLog.enabled';
const KEY = ASK_LOG_SETTING_KEY;

let state: { enabled: boolean; ready: boolean } = { enabled: true, ready: false };
const listeners = new Set<() => void>();
let loading: Promise<void> | null = null;

function emit(): void {
  for (const listener of listeners) listener();
}

function ensureLoaded(): Promise<void> {
  loading ??= AsyncStorage.getItem(KEY)
    .then((value) => {
      if (value === '0') state = { ...state, enabled: false };
    })
    .catch(() => undefined)
    .finally(() => {
      state = { ...state, ready: true };
      emit();
    });
  return loading;
}

/** The stored choice; on when never set or unreadable. */
export async function askLogEnabled(): Promise<boolean> {
  await ensureLoaded();
  return state.enabled;
}

export function setAskLogEnabled(enabled: boolean): void {
  state = { ...state, enabled };
  emit();
  void AsyncStorage.setItem(KEY, enabled ? '1' : '0').catch(() => undefined);
}

/**
 * Sign-out: the stored choice goes with the account, and the next person on
 * this phone starts from the default.
 */
export async function forgetAskLogSetting(): Promise<void> {
  state = { enabled: true, ready: true };
  loading = Promise.resolve();
  emit();
  await AsyncStorage.removeItem(KEY);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  void ensureLoaded();
  return () => {
    listeners.delete(listener);
  };
}

export function useAskLogSetting(): {
  enabled: boolean;
  ready: boolean;
  setEnabled: (on: boolean) => void;
} {
  const snapshot = useSyncExternalStore(
    subscribe,
    () => state,
    () => state,
  );
  const setEnabled = useCallback((on: boolean) => setAskLogEnabled(on), []);
  return { enabled: snapshot.enabled, ready: snapshot.ready, setEnabled };
}
