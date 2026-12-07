/**
 * Re-opens a launch/widget link the router never showed.
 *
 * Renders nothing. Mounted inside the lock, auth and intro gates (beside
 * `QuickShortcutRouting`), so it only acts once the app can show a screen. It
 * waits a moment for the normal route to win; if the target is not up by then —
 * the link arrived under the splash, the lock, the intro or before sign-in, or
 * the navigator remounted at Home — it opens it.
 *
 * Reaching the target marks it done, except a widget sentence: that is done
 * only once the voice screen has filed the inbox draft (see `voice.tsx`).
 */
import { useEffect, useRef } from 'react';
import * as Linking from 'expo-linking';
import { usePathname } from 'expo-router';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { useAuth } from '@/lib/auth';
import { openDeepLink } from '@/lib/deepLink';
import { router } from '@/lib/navigation';
import {
  carriesSentence,
  markLinkHandled,
  onLinkStashed,
  pendingLink,
  stashLink,
} from '@/lib/pendingLink';
import { stripResumeParam } from '@/lib/resumeParam';

const SETTLE_MS = 2500;

// At import of the root layout — before any gate (splash, lock, auth,
// intro) can swallow a navigation — write down the link JS is launched or nudged with.
// `parseResumableLink` keeps only allowlisted targets and params.
if (Platform.OS !== 'web') {
  const stash = (url: string | null): void => {
    if (url) void stashLink(AsyncStorage, stripResumeParam(url));
  };
  Linking.getInitialURL().then(stash, () => undefined);
  Linking.addEventListener('url', (e) => stash(e.url));
}

export function PendingLinkReplay() {
  const { session } = useAuth();
  const pathname = usePathname();
  const here = useRef(pathname);
  useEffect(() => {
    here.current = pathname;
    // Arrived on its own: a plain link is done. A widget sentence is marked once filed instead.
    void pendingLink(AsyncStorage).then((p) => {
      if (p && pathname === `/${p.base}` && !carriesSentence(p)) {
        void markLinkHandled(AsyncStorage, p.key);
      }
    });
  }, [pathname]);

  useEffect(() => {
    if (!session) return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = (): void => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        void pendingLink(AsyncStorage).then((p) => {
          if (!p) return;
          // On the target already (a widget sentence is marked once filed there).
          if (here.current === `/${p.base}`) {
            if (!carriesSentence(p)) void markLinkHandled(AsyncStorage, p.key);
            return;
          }
          openDeepLink(router, p.path);
        });
      }, SETTLE_MS);
    };
    check();
    const off = onLinkStashed(check);
    return () => {
      off();
      clearTimeout(timer);
    };
  }, [session]);

  return null;
}
