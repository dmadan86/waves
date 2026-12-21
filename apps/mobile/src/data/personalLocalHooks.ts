import { useEffect, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { MirrorPersonalRecord } from '@waves/core';

import { useFlagVariant } from '@/lib/flags';
import { syncEngine } from '@/sync';

import { PersonalLocalRuntime, personalLocalMode, type PersonalLocalMode } from './personalLocal';

let current: { ownerId: string; runtime: PersonalLocalRuntime } | null = null;

/** One runtime per signed-in owner; a different owner gets fresh state and fresh keys. */
export function personalRuntime(ownerId: string): PersonalLocalRuntime {
  if (current?.ownerId !== ownerId) {
    const k = (key: string) => `${key}.${ownerId}`;
    current = {
      ownerId,
      runtime: new PersonalLocalRuntime({
        store: syncEngine.localStore,
        // Loaded on first use: the device module pulls in react-native, which flag-off never needs.
        deviceId: async () => (await import('@/lib/device')).deviceId(),
        now: Date.now,
        kv: {
          getItem: (key) => AsyncStorage.getItem(k(key)),
          setItem: (key, value) => AsyncStorage.setItem(k(key), value),
        },
      }),
    };
  }
  return current.runtime;
}

/** The mode for this account: always 'off' when signed out or the flag is not on for them. */
export function usePersonalLocalMode(): PersonalLocalMode {
  return personalLocalMode(useFlagVariant('personal_local_store'));
}

/**
 * What `usePersonalRecords` returns. Off: the server rows, untouched. Shadow: the server rows,
 * while the local store is seeded once and compared (counts only). Local: the local rows.
 */
export function usePersonalShadow(
  server: readonly MirrorPersonalRecord[],
  ownerId: string,
  includeDeleted: boolean,
): readonly MirrorPersonalRecord[] {
  const mode = usePersonalLocalMode();
  const on = mode !== 'off' && ownerId !== '';
  const runtime = on ? personalRuntime(ownerId) : null;
  const snapshot = useSyncExternalStore(
    runtime ? runtime.subscribe : noopSubscribe,
    runtime ? runtime.getSnapshot : emptySnapshot,
  );
  useEffect(() => {
    if (!runtime) return;
    // The seed must finish before the first compare, or every old record reads as drift.
    void runtime
      .seedOnce(server)
      .then(() => runtime.compare(server))
      .catch(() => runtime.noteWriteFailure('local'));
  }, [runtime, server]);
  if (mode !== 'local' || !runtime) return server;
  void snapshot; // re-render when the local store changes
  return runtime.rows(ownerId, includeDeleted);
}

const noopSubscribe = () => () => {};
const EMPTY_SNAPSHOT = {};
const emptySnapshot = () => EMPTY_SNAPSHOT;
