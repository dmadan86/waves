/**
 * The daily tip, as one row on Home's "Needs your attention" (see `HomePromptRows`).
 *
 * It used to be a bottom sheet that opened over Home once a day. A tip can wait,
 * so it is now one inline row from day 3 of use, one tip at a time (the deck
 * still rotates by the day and skips tips already retired). "Got it" retires the
 * tip for good; the close, or "Show me", only rests the row until tomorrow.
 */

import { useStrings } from '@/i18n';
import { useDashboardTips, type Tip } from '@/lib/tips';

export function useTipRow(): { tip: Tip | null; retire: () => void; label: string } {
  const { t } = useStrings();
  const { tip, dismiss } = useDashboardTips(t);
  return { tip, retire: dismiss, label: tip?.route ? t.tips.action : t.misc.gotIt };
}
