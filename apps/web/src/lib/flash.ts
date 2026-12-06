import { useSyncExternalStore } from 'react';

/**
 * One message that outlives the page that set it, so "Expense deleted" can be
 * said after the delete has already navigated away. `undo` is optional.
 */
export interface Flash {
  message: string;
  /** Set by `showFlash`: when it was raised, so a remounted frame does not replay a stale one. */
  at?: number;
  undo?: { label: string; run: () => void | Promise<void> };
}

let current: Flash | null = null;
const listeners = new Set<() => void>();

export function showFlash(flash: Flash): void {
  current = { ...flash, at: Date.now() };
  listeners.forEach((listener) => listener());
}

export function dismissFlash(): void {
  current = null;
  listeners.forEach((listener) => listener());
}

export function currentFlash(): Flash | null {
  return current;
}

export function useFlash(): Flash | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
    () => null,
  );
}

/**
 * The expense a form just saved, so the list it lands on can bring that row in.
 * Peeked rather than taken, because a strict-mode render reads it twice.
 */
let savedExpense: string | null = null;

export function markSavedExpense(id: string): void {
  savedExpense = id;
}

export function peekSavedExpense(): string | null {
  return savedExpense;
}

export function clearSavedExpense(): void {
  savedExpense = null;
}
