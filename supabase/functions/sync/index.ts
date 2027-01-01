/** sync entrypoint: personal Waves. The handling is in `handler.ts`; `business-sync` runs it for Waves Business. */

import { clientsFor, serveWithCors } from '../_shared/auth.ts';
import { handleSync } from './handler.ts';

export * from './handler.ts';

serveWithCors((request) => handleSync(request, clientsFor('public')));
