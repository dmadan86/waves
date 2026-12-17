/**
 * Shared builders for queue and overlay tests: an envelope for one mutation,
 * and a queue built by enqueueing envelopes in order.
 */

import { enqueue, type MutationEnvelope, type QueuedMutation } from '../../src/sync/index.js';

export function envelopeAt(at: string, defaultGroupId: string) {
  return (
    id: string,
    kind: MutationEnvelope['kind'],
    payload: Record<string, unknown>,
    groupId = defaultGroupId,
  ): MutationEnvelope => ({ clientMutationId: id, kind, groupId, clientCreatedAt: at, payload });
}

export function queued(...envelopes: MutationEnvelope[]): QueuedMutation[] {
  let queue: QueuedMutation[] = [];
  for (const item of envelopes) queue = enqueue(queue, item);
  return queue;
}
