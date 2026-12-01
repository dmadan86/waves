/**
 * Opens the group an App Clip just joined, once, after sign-in.
 *
 * Mounted beside `SharedReceiptHandler`, so it runs only once there is a session
 * and the group list has been read. The hint is cleared as it is routed.
 */
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/lib/auth';
import { clipHandoffRoute, parseClipHandoff } from '@/lib/clipHandoff';
import { openDeepLink } from '@/lib/deepLink';
import { router } from '@/lib/navigation';
import { clearClipHandoff, getClipHandoff } from '../../modules/waves-share';

export function ClipHandoffHandler() {
  const { session, loading } = useAuth();
  const ready = !loading && Boolean(session);

  useEffect(() => {
    if (!ready) return;
    const check = async () => {
      const groupId = parseClipHandoff(await getClipHandoff(), Date.now());
      if (!groupId) return;
      await clearClipHandoff();
      openDeepLink(router, clipHandoffRoute(groupId));
    };
    void check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void check();
    });
    return () => sub.remove();
  }, [ready]);

  return null;
}
