'use client';

import { useSyncExternalStore } from 'react';

const KEY = 'waves.rail';
const listeners = new Set<() => void>();

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === 'collapsed';
  } catch {
    return false;
  }
}

export function toggleRail(): void {
  try {
    localStorage.setItem(KEY, read() ? 'open' : 'collapsed');
  } catch {
    /* no storage: the toggle just does nothing */
  }
  listeners.forEach((l) => l());
}

/** Whether the rail is collapsed (per browser; open on the server and without storage). */
export function useRailCollapsed(): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    read,
    () => false,
  );
}
