/**
 * switcher-bonus entrypoint — the thin `Deno.serve` shell.
 *
 * All the handling lives in `handler.ts` as a function over injected
 * boundaries, so it can be tested without Deno or a database.
 *
 * `verify_jwt` is left at its default: only somebody signed in can claim, and
 * only for the account they are signed in as.
 */

import { asCaller, asService, serveWithCors } from '../_shared/auth.ts';
import { handleSwitcherBonus } from './handler.ts';

serveWithCors((request) =>
  handleSwitcherBonus(request, {
    service: asService,
    callerId: async (incoming) => {
      try {
        const { data } = await asCaller(incoming).auth.getUser();
        return data.user?.id ?? null;
      } catch {
        return null;
      }
    },
  }),
);
