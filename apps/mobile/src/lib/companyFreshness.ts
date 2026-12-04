import { useEffect } from 'react';
import { AppState } from 'react-native';

import { syncEngine } from '@/sync/engine';

/** How often an open company screen pulls. The engine's own poll is 5 minutes, too slow for a teammate's change. */
export const COMPANY_PULL_MS = 20_000;

let open = 0;
let timer: ReturnType<typeof setInterval> | null = null;

/**
 * While any company screen is mounted (and the app is on screen), pull every 20s and once on
 * open. Shared by every screen through one timer. Realtime does not cover the company tables,
 * so without this a change made on another device waited for the 5-minute poll.
 */
export function useCompanyFreshness(groupId: string): void {
  useEffect(() => {
    if (!groupId) return;
    open += 1;
    if (open === 1) {
      void syncEngine.flush();
      timer = setInterval(() => {
        if (AppState.currentState === 'active') void syncEngine.flush();
      }, COMPANY_PULL_MS);
    }
    return () => {
      open -= 1;
      if (open === 0 && timer) {
        clearInterval(timer);
        timer = null;
      }
    };
  }, [groupId]);
}
