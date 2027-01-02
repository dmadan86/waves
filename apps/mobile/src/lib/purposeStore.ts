/**
 * What this person uses Waves for (the first-run question). Kept on the phone first and
 * mirrored into `profiles.ui_prefs.intent` so the web and a second device follow; the
 * newest answer wins. Today it decides whether business tools are offered at all.
 */

import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import {
  NO_PURPOSES,
  prefsWithPurposes,
  purposesFromPrefs,
  showsBusiness,
  type Purpose,
  type PurposeAnswer,
} from '@waves/core';

import { useViewerId } from '@/lib/auth';
import { COMPANIES_ENABLED } from '@/lib/companiesEnabled';
import { patchUiPrefs, readUiPrefs } from '@/lib/uiPrefsStore';
import { useViewerInCompany } from '@/lib/useCompanyTab';
import { profileStore, useProfileStore } from '@/lib/voiceSpaceStore';

const store = profileStore<PurposeAnswer>('waves.purposes', NO_PURPOSES);

/** Older than any real answer, so a skip never replaces one this phone has not read yet. */
const SKIPPED: PurposeAnswer = { picks: [], at: 0.5 };

/** Whose account answer has been read (or could not be): before that, "no answer" is a guess. */
let checkedFor: string | null = null;
const checkedSubs = new Set<() => void>();
function setChecked(profileId: string): void {
  checkedFor = profileId;
  checkedSubs.forEach((fn) => fn());
}

/** Save to the account, unless another device has answered since. */
function send(profileId: string, answer: PurposeAnswer): void {
  patchUiPrefs(profileId, (prefs) =>
    purposesFromPrefs(prefs).at > answer.at ? prefs : prefsWithPurposes(prefs, answer),
  );
}

/** `answered` is true once the question was answered or skipped. */
export function usePurposes(): {
  picks: readonly Purpose[];
  answered: boolean;
  /** False while an answer on the account may still be on its way: do not edit `picks` yet. */
  ready: boolean;
  skip: () => void;
  setPicks: (picks: readonly Purpose[]) => void;
} {
  const [saved, setSaved] = useProfileStore(store);
  const profileId = useViewerId();
  const checked = useSyncExternalStore(
    (fn) => {
      checkedSubs.add(fn);
      return () => void checkedSubs.delete(fn);
    },
    () => checkedFor,
  );
  const save = useCallback(
    (next: PurposeAnswer): void => {
      setSaved(next);
      if (profileId) send(profileId, next);
    },
    [profileId, setSaved],
  );
  const setPicks = useCallback(
    (picks: readonly Purpose[]): void => save({ picks: [...picks], at: Date.now() }),
    [save],
  );
  const skip = useCallback((): void => save(SKIPPED), [save]);
  const answered = saved.at > 0;
  return {
    picks: saved.picks,
    answered,
    ready: saved.at >= 1 || checked === profileId,
    setPicks,
    skip,
  };
}

/** Whether to offer business tools: they chose it, or they already belong to a business. */
export function useShowBusiness(): boolean {
  const [saved] = useProfileStore(store);
  const inCompany = useViewerInCompany();
  return COMPANIES_ENABLED && showsBusiness(saved.picks, inCompany);
}

/**
 * Mounted once at the root: brings in a newer answer from another device, or sends one saved
 * offline. Runs again when the app comes back to the front, so an offline answer is not stuck.
 */
export function PurposeSync(): null {
  useProfileStore(store);
  const profileId = useViewerId();
  useEffect(() => {
    if (!profileId) return;
    let live = true;
    const sync = (): void =>
      void Promise.all([readUiPrefs(profileId), store.ready(profileId)])
        .then(([prefs]) => {
          if (!live) return;
          const remote = purposesFromPrefs(prefs);
          const local = store.get();
          if (remote.at > local.at) store.set(remote);
          else if (local.at > remote.at) send(profileId, local);
        })
        .catch(() => undefined)
        .finally(() => {
          if (live) setChecked(profileId);
        });
    sync();
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active') sync();
    });
    return () => {
      live = false;
      app.remove();
    };
  }, [profileId]);
  return null;
}
