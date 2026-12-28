/** business-two-step-authenticator: `two-step-authenticator` for Waves Business, on the schema `business` (see `_shared/business.ts`). */

import { clientsFor, serveWithCors } from '../_shared/auth.ts';
import { enforceRateLimit } from '../_shared/rateLimit.ts';
import { handleTwoStepAuthenticator } from '../two-step-authenticator/handler.ts';

serveWithCors((request) =>
  handleTwoStepAuthenticator(request, {
    ...clientsFor('business'),
    env: (name) => Deno.env.get(name),
    fetchImpl: fetch,
    now: () => Date.now(),
    rateLimit: (service, req, profileId) => enforceRateLimit(service, req, 'two-step', profileId),
  }),
);
