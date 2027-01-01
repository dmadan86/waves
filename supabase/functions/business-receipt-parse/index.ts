/** business-receipt-parse: `receipt-parse` for Waves Business, on the schema `business` (see `_shared/business.ts`). */

import { clientsFor, errorResponse, personalOnly, serveWithCors } from '../_shared/auth.ts';
import { enforceRateLimit } from '../_shared/rateLimit.ts';
import { handleReceiptParse } from '../receipt-parse/handler.ts';

serveWithCors(async (request) => {
  try {
    const { schema, asCaller, asService } = clientsFor('business');
    const service = asService();
    return await handleReceiptParse(request, {
      schema,
      env: (name) => Deno.env.get(name),
      caller: asCaller(request),
      service,
      fetch,
      rateLimit: (profileId) => enforceRateLimit(service, request, 'receipt-parse', profileId),
      readImage: () => Promise.reject(personalOnly('A stored receipt')),
    });
  } catch (error) {
    return errorResponse(error, { fn: 'business-receipt-parse' });
  }
});
