/**
 * Retry-safe writes without a new table.
 *
 * Every write RPC already treats a repeated client id as "same request" (`client_mutation_id`, a caller-chosen group
 * or expense id). The only gap was that each tool call minted a random id. With an `idempotencyKey` the ids are
 * derived from (person, tool, key) instead, so a retried call hits the existing row and returns it.
 */

import { createHash, randomUUID } from 'node:crypto';

import { z } from 'zod';

export const IdempotencyKey = z
  .string()
  .min(8)
  .max(64)
  .optional()
  .describe(
    'Optional. Reuse the same key when retrying this exact call after a timeout or error, and nothing is written twice. Use a new key for a new write.',
  );

/** A stable uuid for (person, tool, key, purpose); a random one when there is no key. */
export function keyedUuid(
  meId: string,
  tool: string,
  key: string | undefined,
  purpose = 'id',
): string {
  if (!key) return randomUUID();
  const h = createHash('sha256').update(`${meId}\0${tool}\0${key}\0${purpose}`).digest();
  h[6] = (h[6]! & 0x0f) | 0x50; // version 5 layout
  h[8] = (h[8]! & 0x3f) | 0x80; // RFC 4122 variant
  const x = h.subarray(0, 16).toString('hex');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}
