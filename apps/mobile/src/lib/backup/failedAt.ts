/**
 * When the most recent backup run that actually broke did so (epoch ms): a
 * thrown error, or a run the app was killed in the middle of. Not a refusal —
 * "on mobile data and set to Wi‑Fi only" is the setting working, not a failure.
 *
 * Cleared by the next successful backup (`saveLastBackup`), so the screen can
 * say "Last backup failed" only while that is still the newest thing that
 * happened. Wiped on unlink and sign-out with the other backup settings.
 *
 * A module of its own, with nothing but AsyncStorage, so the background-run
 * bookkeeping can record a failure without importing the settings module and
 * everything that hangs off it.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

export const FAILED_KEY = 'waves.backup.failed';

const scoped = (ownerId: string): string => `${FAILED_KEY}.${ownerId}`;

/** When the newest failed run broke, or null when none has since the last success. */
export async function loadBackupFailure(ownerId: string): Promise<number | null> {
  if (!ownerId) return null;
  const raw = await AsyncStorage.getItem(scoped(ownerId)).catch(() => null);
  const at = raw === null ? NaN : Number(raw);
  return Number.isFinite(at) && at > 0 ? at : null;
}

export async function saveBackupFailure(ownerId: string, at: number): Promise<void> {
  if (!ownerId) return;
  await AsyncStorage.setItem(scoped(ownerId), String(at));
}

export async function clearBackupFailure(ownerId: string): Promise<void> {
  if (!ownerId) return;
  await AsyncStorage.removeItem(scoped(ownerId));
}
