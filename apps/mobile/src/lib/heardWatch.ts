/**
 * Writes a launch/widget link down the moment JS sees it — imported for its side
 * effect at the very top of the root layout, before any gate (splash, lock,
 * auth, intro) can swallow the navigation. See `pendingLink`.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

import { stashLink } from '@/lib/pendingLink';
import { stripResumeParam } from '@/lib/resumeParam';

if (Platform.OS !== 'web') {
  const stash = (url: string | null): void => {
    // Same strip as `+native-intent`; `parseResumableLink` then keeps only allowlisted targets and params.
    if (url) void stashLink(AsyncStorage, stripResumeParam(url));
  };
  Linking.getInitialURL().then(stash, () => undefined);
  Linking.addEventListener('url', (e) => stash(e.url));
}
