/**
 * What this person uses Waves for (the first-run question). Kept on the phone first and
 * mirrored into `profiles.ui_prefs.intent` so the web and a second device follow; the
 * newest answer wins. Today it decides whether business tools are offered at all.
 */

import { useCallback, useEffect } from 'react';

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
import { useViewerCompanyIds } from '@/lib/useCompanyTab';
import { profileStore } from '@/lib/voiceSpaceStore';

const store = profileStore<PurposeAnswer>('waves.purposes', NO_PURPOSES);

/** `answered` is true once the question was answered or skipped. */
export function usePurposes(): {
  picks: readonly Purpose[];
  answered: boolean;
  setPicks: (picks: readonly Purpose[]) => void;
} {
  const [saved, setSaved] = store.use();
  const profileId = useViewerId();
  const setPicks = useCallback(
    (picks: readonly Purpose[]): void => {
      const next = { picks: [...picks], at: Date.now() };
      setSaved(next);
      if (profileId) patchUiPrefs(profileId, (prefs) => prefsWithPurposes(prefs, next));
    },
    [profileId, setSaved],
  );
  return { picks: saved.picks, answered: saved.at > 0, setPicks };
}

/** Whether to offer business tools: they chose it, or they already belong to a business. */
export function useShowBusiness(): boolean {
  const [saved] = store.use();
  const inCompany = useViewerCompanyIds().length > 0;
  return COMPANIES_ENABLED && showsBusiness(saved.picks, inCompany);
}

/** Mounted once at the root: brings in a newer answer from another device, or sends one saved offline. */
export function PurposeSync(): null {
  store.use();
  const profileId = useViewerId();
  useEffect(() => {
    if (!profileId) return;
    let live = true;
    void readUiPrefs(profileId)
      .then((prefs) => {
        if (!live) return;
        const remote = purposesFromPrefs(prefs);
        const local = store.get();
        if (remote.at > local.at) store.set(remote);
        else if (local.at > remote.at)
          patchUiPrefs(profileId, (bag) => prefsWithPurposes(bag, local));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [profileId]);
  return null;
}
