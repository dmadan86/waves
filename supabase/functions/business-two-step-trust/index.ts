/** business-two-step-trust: `two-step-trust` for Waves Business, on the schema `business` (see `_shared/business.ts`). */

import { clientsFor, serveWithCors } from '../_shared/auth.ts';
import { enforceRateLimit } from '../_shared/rateLimit.ts';
import { handleTwoStepTrust } from '../two-step-trust/handler.ts';

serveWithCors((request) =>
  handleTwoStepTrust(request, {
    ...clientsFor('business'),
    env: (name) => Deno.env.get(name),
    fetchImpl: fetch,
    now: () => Date.now(),
    rateLimit: (service, req, profileId) => enforceRateLimit(service, req, 'two-step', profileId),
  }),
);
