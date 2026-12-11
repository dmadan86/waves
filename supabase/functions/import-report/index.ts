/**
 * import-report — see handler.ts. This file only wires the real dependencies.
 *
 * Needs the R2 secrets every R2 function uses (R2_ACCOUNT_ID, R2_BUCKET,
 * R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY). Optional IMPORT_REPORT_ADMIN_SECRET
 * (>= 32 chars): the bearer the admin console uses for download/delete; set the
 * same value in the admin app. Unset, the service role key is accepted instead.
 *
 * `verify_jwt = false` in config.toml: the admin's bearer need not be a JWT. The
 * app path checks the user's JWT itself (auth.getUser) before doing anything.
 */

import { asCaller, asService, errorResponse, serveWithCors } from '../_shared/auth.ts';
import { r2, r2Configured, rawObjectUrl } from '../_shared/r2.ts';
import { enforceRateLimit } from '../_shared/rateLimit.ts';
import { handleImportReport } from './handler.ts';

serveWithCors(async (request) => {
  try {
    const service = asService();
    return await handleImportReport(request, {
      env: (name) => Deno.env.get(name),
      caller: request.headers.get('Authorization') ? asCaller(request) : null,
      service,
      r2Configured,
      r2: () => ({ client: r2().client, urlFor: rawObjectUrl }),
      rateLimit: (profileId) => enforceRateLimit(service, request, 'import-report', profileId),
    });
  } catch (error) {
    return errorResponse(error, { fn: 'import-report' });
  }
});
