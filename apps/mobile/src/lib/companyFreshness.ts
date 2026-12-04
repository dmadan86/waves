import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { syncEngine } from '@/sync/engine';

/** How often an open company screen pulls. The engine's own poll is 5 minutes, too slow for a teammate's change. */
export const COMPANY_PULL_MS = 20_000;

let open = 0;
let timer: ReturnType<typeof setInterval> | null = null;

/**
 * While a company screen is on top (focused) and the app is on screen, pull every 20s and once on
 * focus. Shared by every screen through one timer. A screen left underneath another in the stack stays
 * mounted, and a backgrounded app keeps its timers, so neither counts: the timer stops when nobody is
 * looking. Realtime does not cover the company tables, so without this a change made on another device
 * waited for the 5-minute poll.
 */
export function useCompanyFreshness(groupId: string): void {
  const [active, setActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => setActive(state === 'active'));
    return () => sub.remove();
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!groupId || !active) return undefined;
      open += 1;
      if (open === 1) {
        void syncEngine.flush();
        timer = setInterval(() => void syncEngine.flush(), COMPANY_PULL_MS);
      }
      return () => {
        open -= 1;
        if (open === 0 && timer) {
          clearInterval(timer);
          timer = null;
        }
      };
    }, [groupId, active]),
  );
}
