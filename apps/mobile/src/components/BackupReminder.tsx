/**
 * The backup reminder, as a row on Home's "Needs your attention" (see
 * `components/home/HomePromptRows`).
 *
 * `lib/backup/reminder` decides whether it applies; this reads what it needs.
 * It never mounts `useBackup` — that reads the ledger and asks Google for the
 * linked address over the network, and the dashboard must not pay a Drive round
 * trip to decide whether to draw a row. Two leaf reads (the stored settings and
 * the day it was last answered) and the record count the sync context already
 * holds are the whole cost.
 *
 * Closing the row answers today's question; tapping it opens the Backup screen,
 * which owns linking, the recovery key and the run itself.
 */

import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/lib/auth';
import { PRIMARY_PROVIDER } from '@/lib/backup/engine';
import { wantsBackupReminder } from '@/lib/backup/reminder';
import { BackupFrequency } from '@/lib/backup/schedule';
import {
  loadBackupReminderDay,
  loadBackupSettings,
  saveBackupReminderDay,
} from '@/lib/backup/settings';
import { providerFor } from '@/lib/cloud/providers';
import { daysUsed } from '@/lib/homePrompts';
import { localDay } from '@/lib/phonePrompt';
import { usePersonalRecords } from '@/data/personal';
import { useSync } from '@/sync';

/** The two local reads, stamped with whose they are so an account switch re-arms them. */
interface Reads {
  readonly owner: string;
  readonly lastBackupAt: number | null;
  readonly frequency: BackupFrequency;
  readonly answeredOn: string | null;
  /** When the reads landed — the "now" and "today" the decision is made at. */
  readonly checkedAt: number;
  readonly today: string;
}

export function useBackupReminder(): { wants: boolean; answer: () => void } {
  const { session, isGuest } = useAuth();
  const ownerId = session?.user?.id ?? '';
  const records = usePersonalRecords();
  const { hydrated, status, hasSynced } = useSync();
  const [reads, setReads] = useState<Reads | null>(null);

  // Read on mount and again every time the app comes back to the foreground,
  // so a phone left open overnight is asked the next day, and a backup made on
  // the Backup screen is seen when Home is back.
  useEffect(() => {
    let alive = true;
    const read = (): void => {
      void Promise.all([
        loadBackupSettings(ownerId).catch(() => null),
        loadBackupReminderDay(ownerId).catch(() => null),
      ]).then(([settings, answeredOn]) => {
        if (alive) {
          setReads({
            owner: ownerId,
            lastBackupAt: settings?.last?.at ?? null,
            frequency: settings?.frequency ?? BackupFrequency.Off,
            answeredOn,
            checkedAt: Date.now(),
            today: localDay(),
          });
        }
      });
    };
    read();
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active') read();
    });
    return () => {
      alive = false;
      app.remove();
    };
  }, [ownerId]);

  // The same "we have actually looked" rule as the restore offer: before the
  // first sync every phone holds zero records, which would hide the reminder
  // for a reason that is not true.
  const firstSyncPending = hydrated && !hasSynced && (status === 'idle' || status === 'syncing');
  const settled = reads?.owner === ownerId && hydrated && !firstSyncPending;
  const today = reads?.today ?? '';

  const wants = wantsBackupReminder({
    signedIn: Boolean(session),
    isGuest,
    configured: providerFor(PRIMARY_PROVIDER).isConfigured(),
    recordCount: records.length,
    daysUsed: daysUsed(session?.user?.created_at, reads?.checkedAt ?? 0),
    lastBackupAt: reads?.lastBackupAt ?? null,
    frequency: reads?.frequency ?? BackupFrequency.Off,
    answeredOn: reads?.answeredOn ?? null,
    today,
    now: reads?.checkedAt ?? 0,
    settled,
  });

  // State first, disk after: the row goes on the tap, and a failed write costs
  // one repeat sooner rather than a stuck row.
  const answer = useCallback(() => {
    setReads((current) => (current ? { ...current, answeredOn: today } : current));
    void saveBackupReminderDay(ownerId, today).catch(() => {});
  }, [ownerId, today]);

  return { wants, answer };
}
