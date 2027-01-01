/** business-revenuecat-webhook: `revenuecat-webhook` for Waves Business, on the schema `business` (see `_shared/business.ts`). */

import { clientsFor, errorResponse, serveWithCors } from '../_shared/auth.ts';
import { handleRevenueCatWebhook } from '../revenuecat-webhook/handler.ts';

serveWithCors(async (request) => {
  try {
    const { schema, asService } = clientsFor('business');
    return await handleRevenueCatWebhook(request, {
      schema,
      env: (name) => Deno.env.get(name),
      service: asService(),
    });
  } catch (error) {
    return errorResponse(error, { fn: 'business-revenuecat-webhook' });
  }
});
