/** business-storage-sweep: `storage-sweep` for Waves Business, on the schema `business` (see `_shared/business.ts`). */

import { clientsFor, serveWithCors } from '../_shared/auth.ts';
import { handleStorageSweep } from '../storage-sweep/handler.ts';

serveWithCors((request) => handleStorageSweep(request, clientsFor('business')));
