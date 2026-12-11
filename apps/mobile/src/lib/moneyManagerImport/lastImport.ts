/**
 * The last Money Manager import on this phone, kept so it can be undone.
 *
 * Only the ids it created, per account: Undo deletes exactly those and nothing
 * else, so an entry added by hand in between, or one a previous import already
 * had, is never touched. Kept on this phone only.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

export interface LastMmImport {
  /** ISO timestamp. */
  readonly at: string;
  readonly ids: readonly string[];
}

const keyFor = (ownerId: string): string => `waves.mmImport.last.${ownerId}`;

export async function loadLastMmImport(ownerId: string): Promise<LastMmImport | null> {
  if (!ownerId) return null;
  try {
    const raw = await AsyncStorage.getItem(keyFor(ownerId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LastMmImport>;
    if (typeof parsed.at !== 'string' || !Array.isArray(parsed.ids)) return null;
    const ids = parsed.ids.filter((id): id is string => typeof id === 'string');
    return ids.length > 0 ? { at: parsed.at, ids } : null;
  } catch {
    return null;
  }
}

export async function saveLastMmImport(ownerId: string, value: LastMmImport): Promise<void> {
  if (!ownerId || value.ids.length === 0) return;
  await AsyncStorage.setItem(keyFor(ownerId), JSON.stringify(value));
}

export async function clearLastMmImport(ownerId: string): Promise<void> {
  if (!ownerId) return;
  await AsyncStorage.removeItem(keyFor(ownerId));
}
