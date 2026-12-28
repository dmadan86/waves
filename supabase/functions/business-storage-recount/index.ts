/** business-storage-recount: `storage-recount` for Waves Business, on the schema `business` (see `_shared/business.ts`). */

import { clientsFor, serveWithCors } from '../_shared/auth.ts';
import { handleStorageRecount } from '../storage-recount/handler.ts';

serveWithCors((request) => handleStorageRecount(request, clientsFor('business')));
