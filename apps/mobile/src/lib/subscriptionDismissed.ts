/** "Not a subscription" on a found repeat payment, remembered on this device by its detector key. */

import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'waves.subscriptions.dismissed';
const EMPTY: ReadonlySet<string> = new Set();

let dismissed: ReadonlySet<string> = EMPTY;
const listeners = new Set<() => void>();
let loaded = false;

function commit(next: ReadonlySet<string>): void {
  dismissed = next;
  for (const l of listeners) l();
}

function load(): void {
  if (loaded) return;
  loaded = true;
  AsyncStorage.getItem(KEY)
    .then((raw) => {
      const keys: unknown = raw ? JSON.parse(raw) : [];
      if (Array.isArray(keys)) commit(new Set([...dismissed, ...keys.map(String)]));
    })
    .catch(() => {});
}

/** `key` is `RecurringCandidate.key`: merchant, direction and currency. */
export function dismissSubscription(key: string): void {
  const next = new Set(dismissed).add(key);
  commit(next);
  void AsyncStorage.setItem(KEY, JSON.stringify([...next])).catch(() => {});
}

export function useDismissedSubscriptions(): ReadonlySet<string> {
  load();
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => dismissed,
    () => EMPTY,
  );
}
