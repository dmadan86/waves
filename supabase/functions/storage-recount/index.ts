/** storage-recount entrypoint: personal Waves. The handling is in `handler.ts`. */

import { clientsFor, serveWithCors } from '../_shared/auth.ts';
import { handleStorageRecount } from './handler.ts';

serveWithCors((request) => handleStorageRecount(request, clientsFor('public')));
