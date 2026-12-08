/**
 * ota entrypoint — the thin `Deno.serve` shell. `verify_jwt = false` in
 * `supabase/config.toml`: devices ask for updates before (and without) any
 * session. It only reads the OTA bucket; the logic is in `handler.ts`.
 */

import { asService, keepAlive, serveWithCors } from '../_shared/auth.ts';
import { otaR2 } from '../_shared/r2.ts';
import { clientHash } from './clientHash.ts';
import { handleOta } from './handler.ts';

serveWithCors((request) =>
  handleOta(request, {
    // The log is never awaited on the response path; this keeps the isolate up until it lands.
    waitUntil: keepAlive,
    async record(c) {
      // The raw client id is hashed here and never leaves this function.
      await asService().rpc('waves_record_ota_checkin', {
        p_client_hash: await clientHash(c.clientId),
        p_platform: c.platform,
        p_runtime: c.runtime,
        p_channel: c.channel,
        p_current_update_id: c.currentUpdateId,
        p_embedded_update_id: c.embeddedUpdateId,
        p_latest_update_id: c.latestUpdateId,
        p_latest_message: c.latestMessage,
        p_latest_created_at: c.latestCreatedAt,
      });
    },
    async getText(key) {
      const { client, endpoint, bucket } = otaR2();
      const path = key.split('/').map(encodeURIComponent).join('/');
      const response = await client.fetch(`${endpoint}/${bucket}/${path}`);
      if (response.status === 404) {
        await response.body?.cancel();
        return null;
      }
      if (!response.ok) throw new Error(`R2 read failed: ${response.status}`);
      return await response.text();
    },
  }),
);
