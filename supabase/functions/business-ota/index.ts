/**
 * business-ota entrypoint: the updates of the Waves Business app, served by the same handler as `ota` from a bucket
 * of its own, read with a key of its own (bucket.ts, docs/ota.md). `verify_jwt = false` in `supabase/config.toml`:
 * phones ask before, and without, any session.
 *
 * Check-ins are not recorded: the adoption log is a personal Waves table.
 */

import { serveWithCors } from '../_shared/auth.ts';
import { handleOta } from '../ota/handler.ts';
import { businessBucket } from './bucket.ts';

serveWithCors((request) => handleOta(request, { getText: businessBucket() }));
