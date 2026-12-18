/**
 * Leftovers of the bank-message reader, removed with the feature (2026-12-17).
 *
 * The JS no longer reads or stores messages, but a phone that used it may still
 * hold: the sealed message database, the auto-read bookkeeping keys, the hourly
 * background task, and drafts made from messages. This clears all of that, once
 * per account per launch and on sign-out. Every step is best effort and silent:
 * nothing here is worth failing a sign-out over, and nothing is reported.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import { smsDrafts } from './smsDraftStore';

const MESSAGES_DB = 'waves-messages.db';
const SMS_TASK = 'waves.sms-auto-read';

async function dropMessageDatabase(): Promise<void> {
  if (Platform.OS === 'web') return;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const SQLite = require('expo-sqlite') as typeof import('expo-sqlite');
  try {
    await SQLite.deleteDatabaseAsync(MESSAGES_DB);
  } catch (error) {
    // Never created is fine; anything else must reach the caller, because
    // sign-out should not claim a wipe while the old inbox rows are still there.
    if (!/exist|not found|no such/i.test(String((error as Error)?.message))) throw error;
  }
}

async function stopBackgroundTask(): Promise<void> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const task = require('expo-background-task') as typeof import('expo-background-task');
    await task.unregisterTaskAsync(SMS_TASK);
  } catch {
    // Never registered, or the module is absent in this build.
  }
}

/** Remove the bank-message database, keys and background task. Throws if the database cannot be deleted. */
export async function purgeLegacySms(ownerId: string): Promise<void> {
  await stopBackgroundTask();
  const keys = [
    'waves.sms_auto_read.armed',
    'waves.sms_auto_read.background',
    `waves.sms_auto_read.last_checked_at.${ownerId}`,
    `waves.sms_drafts.moved.${ownerId}`,
  ];
  await Promise.all(keys.map((key) => AsyncStorage.removeItem(key).catch(() => {})));
  await dropMessageDatabase();
}

/** Delete drafts made from a bank message, open or held, leaving no tombstone. */
export async function dropLegacySmsDrafts(ownerId: string): Promise<void> {
  try {
    await smsDrafts.ensureLoaded(ownerId);
    for (const row of smsDrafts.openDrafts(ownerId)) {
      if ((row.parsed as { source?: unknown } | null)?.source === 'sms') {
        await smsDrafts.purge(ownerId, row.id);
      }
    }
    for (const held of await smsDrafts.heldDrafts(ownerId)) {
      if (held.source === 'sms') await smsDrafts.purge(ownerId, held.captureId);
    }
  } catch {
    // Left for the next launch.
  }
}
