/** The groups last used to split or move an expense into, newest first, kept on the phone. */

import AsyncStorage from '@react-native-async-storage/async-storage';

import { pushRecent } from '@/lib/assistantInline';

const KEY = 'waves.recentSplitGroups';

export async function readRecentSplitGroups(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const list: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export async function rememberSplitGroup(id: string): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(pushRecent(await readRecentSplitGroups(), id)));
  } catch {
    // Recents are a convenience; failing to keep one never blocks the split.
  }
}
