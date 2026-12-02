/**
 * Bearer check for machine-to-machine (cron) endpoints. Audit L6: the
 * service-role key doubled as the cron secret, so a leaked cron config was a
 * leaked master key. When `CRON_SECRET` (>= 32 chars) is set it is the only
 * accepted bearer; unset, the service-role key still works so nothing breaks
 * before the owner rotates the scheduler config.
 */

import { safeEqual } from '../revenuecat-webhook/handler.ts';

export function cronAuthorised(
  authorization: string | null,
  env: (name: string) => string | undefined,
): boolean {
  const cron = env('CRON_SECRET');
  const expected = cron && cron.length >= 32 ? cron : env('SUPABASE_SERVICE_ROLE_KEY');
  return Boolean(expected) && safeEqual(authorization ?? '', `Bearer ${expected}`);
}
