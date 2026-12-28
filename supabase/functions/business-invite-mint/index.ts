/** business-invite-mint: `invite-mint` for Waves Business, on the schema `business` (see `_shared/business.ts`). */

import { clientsFor, requireMembership, serveWithCors } from '../_shared/auth.ts';
import { enforceRateLimit } from '../_shared/rateLimit.ts';
import { handleInviteMint } from '../invite-mint/handler.ts';

serveWithCors((request) =>
  handleInviteMint(request, { ...clientsFor('business'), requireMembership, enforceRateLimit }),
);
