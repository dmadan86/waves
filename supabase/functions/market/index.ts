/** market entrypoint: wires the real clients into `handler.ts` (tested in `handler.test.ts`). */

import { asCaller, asService, serveWithCors } from '../_shared/auth.ts';
import { enforceRateLimit } from '../_shared/rateLimit.ts';
import { handleMarket } from './handler.ts';

serveWithCors((request) =>
  handleMarket(request, {
    asCaller,
    asService,
    env: (name) => Deno.env.get(name),
    fetchImpl: fetch,
    rateLimit: (service, req, profileId) => enforceRateLimit(service, req, 'market', profileId),
  }),
);
