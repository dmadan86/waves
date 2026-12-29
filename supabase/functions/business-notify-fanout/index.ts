/** business-notify-fanout: `notify-fanout` for Waves Business, on the schema `business` (see `_shared/business.ts`). */

import { clientsFor, serveWithCors } from '../_shared/auth.ts';
import { dispatchEmail, handlePushFanout } from '../notify-fanout/handler.ts';

serveWithCors((request) =>
  handlePushFanout(request, {
    asService: clientsFor('business').asService,
    env: (name) => Deno.env.get(name),
    fetchImpl: fetch,
    dispatchEmail,
    app: 'business',
  }),
);
