/** "Not a subscription" on a found repeat payment, remembered on this device per account by its detector key. */

import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const slot = (owner: string): string => `waves.subscriptions.dismissed.${owner}`;
const EMPTY: ReadonlySet<string> = new Set();

const byOwner = new Map<string, ReadonlySet<string>>();
const loaded = new Set<string>();
const listeners = new Set<() => void>();

function commit(owner: string, next: ReadonlySet<string>): void {
  byOwner.set(owner, next);
  for (const l of listeners) l();
}

export function dismissedFor(owner: string | null): ReadonlySet<string> {
  return (owner && byOwner.get(owner)) || EMPTY;
}

function load(owner: string): void {
  if (loaded.has(owner)) return;
  loaded.add(owner);
  AsyncStorage.getItem(slot(owner))
    .then((raw) => {
      const keys: unknown = raw ? JSON.parse(raw) : [];
      if (Array.isArray(keys))
        commit(owner, new Set([...dismissedFor(owner), ...keys.map(String)]));
    })
    .catch(() => {});
}

/** `key` is `RecurringCandidate.key`: merchant, direction and currency. */
export function dismissSubscription(owner: string, key: string): void {
  const next = new Set(dismissedFor(owner)).add(key);
  commit(owner, next);
  void AsyncStorage.setItem(slot(owner), JSON.stringify([...next])).catch(() => {});
}

export function useDismissedSubscriptions(owner: string | null): ReadonlySet<string> {
  if (owner) load(owner);
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => dismissedFor(owner),
    () => EMPTY,
  );
}
