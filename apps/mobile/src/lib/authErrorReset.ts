/**
 * A sign-in error belongs to the attempt that raised it. When the app comes
 * back to the foreground (a relaunch from the task switcher keeps the screen
 * mounted) an old "Could not sign in" would sit over a fresh door, so it is
 * cleared then, unless a provider round-trip is still in flight.
 */

import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { shouldClearAuthError } from '@/lib/authErrorResetPure';

export function useClearAuthErrorOnForeground(clear: () => void, busy: boolean): void {
  const busyRef = useRef(busy);
  const clearRef = useRef(clear);
  useEffect(() => {
    busyRef.current = busy;
    clearRef.current = clear;
  });
  useEffect(() => {
    clear();
    const sub = AppState.addEventListener('change', (next) => {
      if (shouldClearAuthError(next, busyRef.current)) clearRef.current();
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
