/**
 * Credits, in the hero's quick-action row where Settle up sits for Free users
 * (Pro has no credits, so they keep Settle up). Same behaviour as the old Home
 * tile: opens the credits sheet via useRewardedAdOffer, amber when low.
 * Render `sheet` once beside the row.
 */

import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';

import { fill, plural, useStrings } from '@/i18n';
import { queryCredits } from '@/lib/adCredits';
import { useViewerId } from '@/lib/auth';
import { homeCreditsAction } from '@/lib/isHomeCreditsLow';
import { useEntitlement } from '@/lib/useEntitlement';
import { useRewardedAdOffer } from '@/lib/useRewardedAdOffer';

export interface HeroCreditsAction {
  label: string;
  accessibilityLabel: string;
  /** 0 when low, so the disc shows the same dot as before. */
  badge?: number;
  highlight: boolean;
  onPress: () => void;
}

export function useHeroCreditsAction(): { action: HeroCreditsAction | null; sheet: ReactNode } {
  const { t, locale } = useStrings();
  const viewerId = useViewerId();
  // While the plan is still being read, keep Settle up: no flash for Pro.
  const { isPaid, resolving } = useEntitlement();
  const adOffer = useRewardedAdOffer();
  const credits = useQuery({
    queryKey: ['credits', viewerId],
    queryFn: queryCredits,
    enabled: !!viewerId,
  });
  const balance = credits.data?.credits;
  const a = homeCreditsAction(balance, credits.data?.costs.voice);
  const action: HeroCreditsAction | null =
    viewerId && !isPaid && !resolving
      ? {
          label: fill(t.homeDash[a.labelKey], { n: balance ?? 0 }),
          accessibilityLabel: `${plural(locale, balance ?? 0, t.credits.balance)}. ${t.homeDash.getCredits}`,
          badge: a.badge,
          highlight: a.highlight,
          onPress: () => void adOffer.offer('voice', { userInitiated: true, homeCredits: true }),
        }
      : null;
  return { action, sheet: adOffer.sheet };
}
