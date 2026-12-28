/** business-export-data: `export-data` for Waves Business, on the schema `business` (see `_shared/business.ts`). */

import { clientsFor, serveWithCors } from '../_shared/auth.ts';
import { enforceRateLimit } from '../_shared/rateLimit.ts';
import { handleExportData } from '../export-data/handler.ts';

serveWithCors((request) =>
  handleExportData(request, { ...clientsFor('business'), enforceRateLimit }),
);
