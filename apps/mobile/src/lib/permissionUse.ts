/**
 * Whether this phone has ever used a feature that needs a permission, so Home
 * reminds only somebody who would miss it (`lib/permissionReminders`).
 *
 * The permission state alone cannot say this: the first-run ask raises the
 * microphone dialog for everybody, so "mic denied" does not mean they ever
 * tried voice. Device-level on purpose, like the permission itself.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

export type PermissionUse = 'location' | 'voice';

const key = (use: PermissionUse): string => `waves.permissionUse.${use}`;
const marked = new Set<PermissionUse>();

/** Record a use. Cheap to call on every use: it writes once per process. */
export function markPermissionUse(use: PermissionUse): void {
  if (marked.has(use)) return;
  marked.add(use);
  void AsyncStorage.setItem(key(use), '1').catch(() => {});
}

export async function hasPermissionUse(use: PermissionUse): Promise<boolean> {
  if (marked.has(use)) return true;
  return (await AsyncStorage.getItem(key(use)).catch(() => null)) === '1';
}
