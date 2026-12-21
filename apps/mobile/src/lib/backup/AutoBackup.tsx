/**
 * The automatic half of "Automatic backup: Daily / Weekly / Monthly".
 *
 * A headless component, mounted once inside the lock and auth gates. It renders
 * nothing; it exists because the only honest source for the ledger is a hook,
 * and a hook needs somewhere to live.
 *
 * What it deliberately is *not* is a background task. There is no OS alarm here
 * — no `expo-background-task`, no `WorkManager`, no BGTaskScheduler. A phone
 * that has not been opened in a week has not backed up in a week, and the screen
 * says when the last one was rather than implying a schedule the OS never
 * promised to keep. (Both platforms treat background work as discretionary:
 * iOS decides when, or whether, a refresh task runs, and Android's Doze defers
 * everything on an idle device. An app that says "daily" and means it needs a
 * native module and a battery conversation, and that is a separate decision.)
 *
 * So: check when the app comes to the foreground, and once on mount. That is
 * enough to make a daily backup happen daily for anyone who opens the app
 * daily, which is the population the setting is for.
 */

import { coupleBridge } from './coupleBridge';
import { captureE2eeOwner, useE2eeReady } from '@/e2ee/runtime';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { usePersonalRecords } from '@/data/personal';
import { useAuth } from '@/lib/auth';
import { reportHandled } from '@/lib/observability';
import { useSync } from '@/sync';

import { recoverBackground } from './background';
import { runBackup } from './engine';
import { useBackupExtras } from './useBackupExtras';
import { localFilesPort } from './localFiles';
import { hasCoupleBackupData } from './autoBackupData';
import { loadRecoveryKey } from './recoveryKey';
import { isDue } from './schedule';
import { loadBackupSettings, saveLastBackup } from './settings';
import { resolveTier, tierAllowsBackup } from './tier';

/** Don't re-ask the question more than this often, however often we foreground. */
const CHECK_THROTTLE_MS = 5 * 60 * 1000;

export function AutoBackup() {
  const { session } = useAuth();
  const ownerId = session?.user?.id ?? '';
  const e2eeReady = useE2eeReady(ownerId);
  const records = usePersonalRecords();
  // Until the mirror is off disk and the first sync has landed (or given up),
  // an empty ledger means "not looked yet", and sealing it would replace a good
  // backup with a blank one.
  const { hydrated, status, hasSynced } = useSync();
  const settled =
    e2eeReady && hydrated && !(!hasSynced && (status === 'idle' || status === 'syncing'));

  // The newest ledger, read at the moment a check fires rather than captured
  // when the effect was set up — the effect must not re-subscribe to AppState
  // every time somebody adds an expense.
  const recordsRef = useRef(records);
  useEffect(() => {
    recordsRef.current = records;
  }, [records]);

  const { bodyV2, hasExtras } = useBackupExtras(ownerId);
  const hasExtrasRef = useRef(hasExtras);
  useEffect(() => {
    hasExtrasRef.current = hasExtras;
  }, [hasExtras]);
  const extrasRef = useRef(bodyV2);
  useEffect(() => {
    extrasRef.current = bodyV2;
  }, [bodyV2]);

  const lastCheckRef = useRef(0);

  useEffect(() => {
    if (!ownerId || !settled) return;
    let alive = true;

    const check = async (): Promise<void> => {
      const isCurrent = captureE2eeOwner(ownerId);
      const now = Date.now();
      if (now - lastCheckRef.current < CHECK_THROTTLE_MS) return;
      lastCheckRef.current = now;

      await recoverBackground(ownerId);
      if (!alive || !isCurrent()) return;
      // Nothing to protect, and an empty seal is the one thing that must never go out.
      if (
        recordsRef.current.length === 0 &&
        !(extrasRef.current && hasExtrasRef.current) &&
        !hasCoupleBackupData(coupleBridge.backup())
      )
        return;
      const settings = await loadBackupSettings(ownerId);
      if (!alive || !isCurrent()) return;
      if (!isDue(settings.last?.at ?? null, settings.frequency, now)) return;

      // The keystore read is now only here to answer the tier question for an
      // account carried over from the build before tiers — the engine finds,
      // adopts or mints the key it actually seals with.
      const tier = resolveTier(
        settings.tier,
        (await loadRecoveryKey(ownerId)) !== null,
        settings.keySeen,
      );
      if (!alive || !isCurrent()) return;
      // On Extra protection nothing goes out until the person has been shown
      // the key and said they have it: a backup they cannot open is worse than
      // none. On Standard there is nothing to have kept, so there is no gate.
      if (!tierAllowsBackup(tier, settings.keySeen)) return;

      if (!alive || !isCurrent()) return;
      const couple = coupleBridge.backup();
      if (!alive || !isCurrent()) return;
      const result = await runBackup({
        ownerId,
        records: recordsRef.current,
        couple,
        bodyV2: extrasRef.current,
        files: localFilesPort,
        tier,
        network: settings.network,
        // The whole point of the network preference is to gate *this* run.
        manual: false,
        knownBackupAt: settings.last?.at ?? null,
        isCurrent,
      });
      if (!alive || !isCurrent() || !result.ok) return;
      await saveLastBackup(ownerId, result.last);
    };

    // Everything in here is best effort and silent. An automatic backup that
    // failed is visible where it belongs — the "Last backup" line on the
    // settings screen, which will still be showing the older date — not as an
    // alert over whatever the person was actually doing.
    const run = (): void => {
      void check().catch((error: unknown) => reportHandled(error, 'backup.auto'));
    };

    run();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') run();
    });
    return () => {
      alive = false;
      subscription.remove();
    };
  }, [ownerId, settled]);

  return null;
}
