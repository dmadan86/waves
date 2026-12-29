/** export-data entrypoint: personal Waves. The handling is in `handler.ts`. */

import { clientsFor, serveWithCors } from '../_shared/auth.ts';
import { enforceRateLimit } from '../_shared/rateLimit.ts';
import { handleExportData } from './handler.ts';

serveWithCors((request) =>
  handleExportData(request, { ...clientsFor('public'), enforceRateLimit }),
);
