/**
 * business-ota entrypoint: the updates of the Waves Business app, served by the same handler as `ota` from a bucket
 * of its own (`BUSINESS_OTA_R2_BUCKET`, see bucket.ts and docs/ota.md). `verify_jwt = false` in
 * `supabase/config.toml`: phones ask before, and without, any session.
 *
 * Check-ins are not recorded: the adoption log is a personal Waves table.
 */

import { serveWithCors } from '../_shared/auth.ts';
import { r2Account } from '../_shared/r2.ts';
import { handleOta } from '../ota/handler.ts';
import { businessOtaText } from './bucket.ts';

const getText = businessOtaText(async (bucket, key) => {
  const { client, endpoint } = r2Account();
  const path = key.split('/').map(encodeURIComponent).join('/');
  const response = await client.fetch(`${endpoint}/${bucket}/${path}`);
  if (response.status === 404) {
    await response.body?.cancel();
    return null;
  }
  if (!response.ok) throw new Error(`Business OTA: R2 read failed: ${response.status}`);
  return await response.text();
});

serveWithCors((request) => handleOta(request, { getText }));
