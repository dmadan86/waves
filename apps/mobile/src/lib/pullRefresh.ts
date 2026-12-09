import { useCallback, useState } from 'react';

import { useSync } from '@/sync';

/**
 * Pull-to-refresh that only spins when the user actually pulled.
 *
 * The lists read local-first (ADR-005), so a background offline→cloud sync is
 * not a refresh and must not spin the control on its own — bound to the sync
 * status, the native spinner appeared unbidden on every flush and read as a
 * reload nobody asked for. Here the spinner is tied to the gesture: it shows
 * from the pull until the flush it kicked off settles, and background sync
 * never touches it. The SyncBanner already says when work is in flight.
 */
/** The longest a pull-to-refresh spinner stays up, whatever the sync does. */
export const REFRESH_CAP_MS = 10_000;

export function usePullRefresh(): { refreshing: boolean; onRefresh: () => void } {
  const { flush } = useSync();
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    // Never longer than REFRESH_CAP_MS: a sync that hangs on a bad network used
    // to leave the spinner (and the page pulled down under it) on screen
    // indefinitely. The sync itself carries on; only the spinner lets go.
    void Promise.race([
      Promise.resolve(flush()),
      new Promise((resolve) => setTimeout(resolve, REFRESH_CAP_MS)),
    ]).finally(() => setRefreshing(false));
  }, [flush]);

  return { refreshing, onRefresh };
}
