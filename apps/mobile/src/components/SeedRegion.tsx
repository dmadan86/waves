import { useEffect, useRef } from 'react';

import { currencyForCountry } from '@waves/core';

import { deviceCountry } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { shouldSeedRegion } from '@/lib/seedRegionPure';

/** Writes the phone's region to a brand-new profile, once. Offline: retried next launch. */
export function SeedRegion() {
  const { session, profile, updateProfile } = useAuth();
  const tried = useRef<string | null>(null);
  useEffect(() => {
    if (!session || !profile || tried.current === profile.id) return;
    const country = deviceCountry();
    const currency = country ? currencyForCountry(country) : null;
    if (
      !country ||
      !currency ||
      !shouldSeedRegion({
        countryCode: profile.country_code,
        accountCreatedAt: session.user.created_at,
        now: Date.now(),
      })
    )
      return;
    tried.current = profile.id;
    void updateProfile({ country_code: country, default_currency: currency }).catch(() => {
      tried.current = null;
    });
  }, [session, profile, updateProfile]);
  return null;
}
