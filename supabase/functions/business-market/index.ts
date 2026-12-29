/** business-market: `market` for Waves Business, on the schema `business` (see `_shared/business.ts`). */

import { clientsFor, serveWithCors } from '../_shared/auth.ts';
import { enforceRateLimit } from '../_shared/rateLimit.ts';
import { handleMarket } from '../market/handler.ts';

serveWithCors((request) =>
  handleMarket(request, {
    ...clientsFor('business'),
    env: (name) => Deno.env.get(name),
    fetchImpl: fetch,
    rateLimit: (service, req, profileId) => enforceRateLimit(service, req, 'market', profileId),
  }),
);
