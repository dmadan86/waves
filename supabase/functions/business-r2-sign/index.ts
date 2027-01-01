/** business-r2-sign: `r2-sign` for Waves Business, on the schema `business` (see `_shared/business.ts`). */

import { clientsFor, serveWithCors } from '../_shared/auth.ts';
import { objectUrl, r2 } from '../_shared/r2.ts';
import { handleR2Sign } from '../r2-sign/handler.ts';

serveWithCors((request) =>
  handleR2Sign(request, {
    ...clientsFor('business'),
    r2,
    // A profile photo is the shared account's file, so it keeps its own key.
    objectUrl: (bucket, path) =>
      objectUrl(bucket, path, bucket === 'avatars' ? 'public' : 'business'),
  }),
);
