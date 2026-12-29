/** business-invite-accept: `invite-accept` for Waves Business, on the schema `business` (see `_shared/business.ts`). */

import { clientsFor, serveWithCors } from '../_shared/auth.ts';
import { enforceInviteLimit, enforceRateLimit } from '../_shared/rateLimit.ts';
import { handleInviteAccept } from '../invite-accept/handler.ts';

// No `claimSecret`: a Telegram group is personal Waves, so its claim links mean nothing here.
serveWithCors((request) =>
  handleInviteAccept(request, {
    ...clientsFor('business'),
    enforceRateLimit,
    enforceInviteLimit,
  }),
);
