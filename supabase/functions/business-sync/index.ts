/** business-sync: `sync` for Waves Business, on the schema `business` (see `_shared/business.ts`). */

import { clientsFor, serveWithCors } from '../_shared/auth.ts';
import { handleSync } from '../sync/handler.ts';

serveWithCors((request) => handleSync(request, clientsFor('business')));
