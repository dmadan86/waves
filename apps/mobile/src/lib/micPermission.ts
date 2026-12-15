import { Linking } from 'react-native';

import { ensurePermission, type PermissionState } from '@/lib/permissionFlow';
import { markPermissionUse } from '@/lib/permissionUse';

interface PermissionSource {
  getPermissionsAsync(): Promise<PermissionState>;
  requestPermissionsAsync(): Promise<PermissionState>;
}

/**
 * Microphone + speech permission through the shared explainer-then-native flow.
 * `byVoice` is false only for the first-run ask, which is not somebody trying
 * voice; every other call is, and Home may later remind them if the mic is off.
 */
export function ensureMicPermission(
  speech: PermissionSource,
  direct = false,
  byVoice = true,
): Promise<PermissionState> {
  if (byVoice) markPermissionUse('voice');
  return ensurePermission('mic', {
    check: () => speech.getPermissionsAsync().catch(() => ({ granted: false, canAskAgain: true })),
    request: () => speech.requestPermissionsAsync(),
    openSettings: () => Linking.openSettings(),
    direct,
  });
}
