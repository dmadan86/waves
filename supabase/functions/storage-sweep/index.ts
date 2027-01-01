/** storage-sweep entrypoint: personal Waves. The handling is in `handler.ts`. */

import { clientsFor, serveWithCors } from '../_shared/auth.ts';
import { handleStorageSweep } from './handler.ts';

serveWithCors((request) => handleStorageSweep(request, clientsFor('public')));
