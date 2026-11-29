import { useEffect, useRef } from 'react';

import { currencyForCountry } from '@waves/core';

import { useGroups } from '@/data/hooks';
import { usePersonalRecords } from '@/data/personal';
import { deviceCountry } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { isDemoGroupId } from '@/demo/ids';
import { regionSeed } from '@/lib/seedRegionPure';
import { useSync } from '@/sync';

/** Writes the phone's region to a brand-new profile, once. Offline: retried next launch. */
export function SeedRegion() {
  const { session, profile, updateProfile } = useAuth();
  const groups = useGroups();
  const { hasSynced } = useSync();
  const tried = useRef<string | null>(null);
  const ready = hasSynced && !groups.isLoading;
  const groupCount = groups.data.filter((g) => !isDemoGroupId(g.id)).length;
  const personalCount = usePersonalRecords().length;
  useEffect(() => {
    if (!session || !profile || !ready || tried.current === profile.id) return;
    const country = deviceCountry();
    const patch = regionSeed({
      countryCode: profile.country_code,
      currency: profile.default_currency,
      accountCreatedAt: session.user.created_at,
      now: Date.now(),
      groupCount,
      personalCount,
      deviceCountry: country,
      deviceCurrency: country ? (currencyForCountry(country) ?? null) : null,
    });
    if (!patch) return;
    tried.current = profile.id;
    void updateProfile(patch).catch(() => {
      tried.current = null;
    });
  }, [session, profile, ready, groupCount, personalCount, updateProfile]);
  return null;
}
