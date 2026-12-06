'use client';

/**
 * Keyboard shortcuts, one place.
 *
 * Single keys (A, N, ?, /, G then H) never fire while somebody types, with a
 * modifier held, or while a dialog is open; Cmd/Ctrl+K is the exception
 * because it means "search" everywhere. The single keys can be switched off in
 * Settings (localStorage, per browser).
 */

import { useEffect, useSyncExternalStore } from 'react';

const KEY = 'waves.shortcuts.off';
const listeners = new Set<() => void>();

function read(): boolean {
  try {
    return localStorage.getItem(KEY) !== '1';
  } catch {
    return true;
  }
}

export function setShortcutsEnabled(on: boolean): void {
  try {
    if (on) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, '1');
  } catch {
    /* private window: the switch just lasts nothing */
  }
  listeners.forEach((l) => l());
}

export function useShortcutsEnabled(): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    read,
    () => true,
  );
}

/** True when the key press belongs to a field, not to the app. */
export function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as Partial<HTMLElement> | null;
  if (!el || typeof el.tagName !== 'string') return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

/** No shortcut, Cmd/Ctrl+K included, fires from a field or while a dialog is open. */
export function isBlocked(target: EventTarget | null, dialogOpen: boolean): boolean {
  return dialogOpen || isTypingTarget(target);
}

export type GoTarget = 'home' | 'groups' | 'friends' | 'activity' | 'settings';

export interface ShortcutHandlers {
  palette: () => void;
  help: () => void;
  add: () => void;
  newGroup: () => void;
  go: (to: GoTarget) => void;
}

const GO: Record<string, GoTarget> = {
  h: 'home',
  g: 'groups',
  f: 'friends',
  a: 'activity',
  s: 'settings',
};

export type KeyHit =
  { action: 'palette' | 'help' | 'add' | 'newGroup' | 'pending' } | { action: 'go'; to: GoTarget };

/** What a key press means, or null. `pending` is true after a lone `g`. */
export function resolveKey(
  event: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey'>,
  pending: boolean,
  enabled: boolean,
): KeyHit | null {
  const key = event.key.toLowerCase();
  if ((event.metaKey || event.ctrlKey) && key === 'k') return { action: 'palette' };
  if (!enabled || event.metaKey || event.ctrlKey || event.altKey) return null;
  if (pending) {
    const to = GO[key];
    return to ? { action: 'go', to } : null;
  }
  if (event.key === '?') return { action: 'help' };
  if (key === '/') return { action: 'palette' };
  if (key === 'a') return { action: 'add' };
  if (key === 'n') return { action: 'newGroup' };
  if (key === 'g') return { action: 'pending' };
  return null;
}

export function useShortcuts(handlers: ShortcutHandlers, enabled: boolean): void {
  useEffect(() => {
    let pending = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented) return;
      if (isBlocked(event.target, !!document.querySelector('dialog[open]'))) return;
      const hit = resolveKey(event, pending, enabled);
      pending = false;
      clearTimeout(timer);
      if (!hit) return;
      event.preventDefault();
      if (hit.action === 'pending') {
        pending = true;
        timer = setTimeout(() => (pending = false), 1200);
      } else if (hit.action === 'go') handlers.go(hit.to);
      else handlers[hit.action]();
    }
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      clearTimeout(timer);
    };
  }, [handlers, enabled]);
}
