/** Which calm panel is open over the app: the Spaces picker, Everything, or the Ask sheet. */

import { useSyncExternalStore } from 'react';

export type CalmPanel = 'spaces' | 'menu' | 'ask' | null;

let panel: CalmPanel = null;
const listeners = new Set<() => void>();

export function setCalmPanel(next: CalmPanel): void {
  if (next === panel) return;
  panel = next;
  listeners.forEach((l) => l());
}

export const getCalmPanel = (): CalmPanel => panel;

export function useCalmPanel(): CalmPanel {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => panel,
  );
}
