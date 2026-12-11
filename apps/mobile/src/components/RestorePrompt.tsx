/**
 * The offer to bring a Drive backup back, as a row on Home's "Needs your
 * attention" (see `components/home/HomePromptRows`).
 *
 * ## The one thing it must never do
 *
 * Appear for somebody who already has their data, or promise a backup that is
 * not there. `lib/backup/restorePrompt` holds the first decision and the
 * reasoning behind every condition; on top of it the row waits for a lookup that
 * actually *finds* the backup file on Drive (`backupExists`: one folder listing,
 * nothing opened). A phone with no Drive account linked cannot be looked in, so
 * it gets no row; Settings > Backup still leads with "Restore my data".
 *
 * ## Why the tap leaves this screen
 *
 * It goes to the Backup screen with `?restore=<nonce>`, which runs the same scan
 * the "Restore my data" button there has always run and draws every outcome
 * (found, needs a key, key lost, dead grant). The row asks; that screen answers.
 *
 * ## Dismissal
 *
 * Sticky until the next sign-in on this device, for this account (the flag is
 * written by `markRestorePromptDismissed`, owner-scoped, and rides the sign-out
 * wipe). Taking the offer marks it too.
 */

import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '@/lib/auth';
import {
  armRestorePending,
  loadRestorePending,
  loadRestorePromptDismissed,
  markRestorePromptDismissed,
} from '@/lib/backup/settings';
import { restoreOffer, RestoreOffer } from '@/lib/backup/restorePrompt';
import { coupleBridge } from '@/lib/backup/coupleBridge';
import { backupExists, PRIMARY_PROVIDER } from '@/lib/backup/engine';
import { providerFor } from '@/lib/cloud/providers';
import { loadTokens } from '@/lib/cloud/tokens';
import { usePersonalRecords } from '@/data/personal';
import { useSync } from '@/sync';
import { useE2eeReady } from '@/e2ee/runtime';

/** What the two local reads say about one account. */
interface AccountReads {
  /** Whose answers these are — see `useAccountReads` for why it is carried. */
  readonly owner: string;
  /** This account has already answered the offer on this device. */
  readonly dismissed: boolean;
  /** Seen empty after sign-in and not yet restored or started fresh. */
  readonly restorePending: boolean;
  /** A Drive account is linked. Chooses the copy, never the answer. */
  readonly linked: boolean;
}

/**
 * The dismissal flag and the Drive tokens, read together and stamped with whose
 * they are.
 *
 * Both defaults are the dangerous ones — "not dismissed" would show the popup
 * to somebody who closed it, "not linked" would promise a linked phone a Google
 * consent sheet it is not about to see — so nothing may be decided until both
 * have landed. That is what the stamp is for: readiness is `owner === ownerId`
 * rather than a flag somebody has to remember to lower, so switching accounts
 * re-arms it for free instead of showing B the answers A gave. The same shape
 * `useBackup` uses for its own first read, and for the same reason.
 *
 * Read together because they are two disk reads on the same event with nothing
 * to say to each other, and because a half-read state has no meaning here.
 * Neither can throw into the screen: a failure reads as "not answered", which
 * costs one repeat rather than silently burying the feature.
 */
function useAccountReads(ownerId: string): {
  reads: AccountReads | null;
  dismiss: () => void;
  arm: () => void;
} {
  const [reads, setReads] = useState<AccountReads | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [dismissed, tokens, restorePending] = await Promise.all([
        loadRestorePromptDismissed(ownerId).catch(() => false),
        loadTokens(PRIMARY_PROVIDER, ownerId)
          .catch(() => null)
          .then((t) => t ?? providerFor(PRIMARY_PROVIDER).ambient?.() ?? null),
        loadRestorePending(ownerId),
      ]);
      if (alive) setReads({ owner: ownerId, dismissed, linked: tokens !== null, restorePending });
    })();
    return () => {
      alive = false;
    };
  }, [ownerId]);

  // State first, disk after: the popup goes away on the tap rather than a round
  // trip later, and a write that fails costs one repeat, not a stuck card.
  const dismiss = useCallback(() => {
    setReads((current) => (current ? { ...current, dismissed: true } : current));
    void markRestorePromptDismissed(ownerId).catch(() => {});
  }, [ownerId]);

  const arm = useCallback(() => {
    void armRestorePending(ownerId)
      .then((pending) => {
        if (pending)
          setReads((current) => (current ? { ...current, restorePending: true } : current));
      })
      .catch(() => {});
  }, [ownerId]);

  return { reads, dismiss, arm };
}

export function useRestoreOffer(): { wants: boolean; dismiss: () => void } {
  const { session, isGuest } = useAuth();
  const ownerId = session?.user?.id ?? '';
  const records = usePersonalRecords();
  const { hydrated, status, hasSynced } = useSync();
  const e2eeReady = useE2eeReady(ownerId);
  const { reads, dismiss, arm } = useAccountReads(ownerId);

  // A build with no OAuth client id can neither back up nor restore, so there is
  // nothing here to offer. Synchronous — it is a compiled-in constant plus a
  // native-module check, not a lookup.
  const configured = providerFor(PRIMARY_PROVIDER).isConfigured();

  /**
   * "We have actually looked." The mirror off disk is not enough on its own: the
   * personal ledger arrives with the ordinary sync pull, so between hydration
   * and the session's first successful sync every phone in the world holds zero
   * records. That window is exactly where a returning user would be asked
   * whether they had lost their data.
   *
   * Bounded the same way the dashboard's own `pendingFirstSync` is (see
   * `data/hooks`): the first flush resolves either to `lastSyncedAt` being set
   * or to a status that says the network cannot answer, and in the second case
   * the local snapshot is the best there is and the question becomes fair again.
   */
  const firstSyncPending = hydrated && !hasSynced && (status === 'idle' || status === 'syncing');
  const settled = reads?.owner === ownerId && hydrated && e2eeReady && !firstSyncPending;

  const offer = restoreOffer({
    signedIn: Boolean(session),
    isGuest,
    configured,
    connected: reads?.linked ?? false,
    recordCount: records.length,
    coupleCount: coupleBridge.count() + coupleBridge.formerCount(),
    settled,
    dismissed: reads?.dismissed ?? false,
    restorePending: reads?.restorePending ?? false,
  });
  // Only a linked account can be looked in, and only a backup that is found is offered.
  const lookup = offer === RestoreOffer.Restore;
  const [found, setFound] = useState<string | null>(null);
  useEffect(() => {
    if (!lookup || found === ownerId) return;
    let alive = true;
    void backupExists(ownerId)
      .catch(() => false)
      .then((yes) => {
        if (alive && yes) setFound(ownerId);
      });
    return () => {
      alive = false;
    };
  }, [lookup, found, ownerId]);

  // An empty, settled phone is a fresh one: remember it, so adding an entry does
  // not quietly end the chance to restore.
  const fresh =
    settled &&
    Boolean(session) &&
    !isGuest &&
    configured &&
    records.length === 0 &&
    coupleBridge.count() + coupleBridge.formerCount() === 0;
  useEffect(() => {
    // Not re-armed after a decision: 'done' reads back as not pending and the
    // store keeps it done.
    if (fresh && reads?.owner === ownerId && !reads.restorePending) arm();
  }, [fresh, reads, ownerId, arm]);

  return { wants: lookup && found === ownerId, dismiss };
}
