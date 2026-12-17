/**
 * Test-only: runs one mutation through a `SyncSession` driven by stubbed
 * Supabase clients (no Deno, no network, no database). The caller-scoped
 * client answers every RPC with `error`; the service client answers reads with
 * nothing and inserts with success. Lives under `_shared/test`, so never
 * deployed.
 */

import { vi } from 'vitest';

import { SyncSession } from '../../sync/index.ts';

function caller(error: { message: string } | null) {
  const rpc = vi.fn(() => Promise.resolve({ data: null, error }));
  return { client: { rpc } as never, rpc };
}

function service() {
  const from = vi.fn(() => {
    const builder: Record<string, unknown> = { insert: () => Promise.resolve({ error: null }) };
    builder.select = () => builder;
    builder.eq = () => builder;
    builder.maybeSingle = () => Promise.resolve({ data: null, error: null });
    return builder;
  });
  return { from } as never;
}

export function mutationRunner(options: { owner: string; groupId: string; at: string }) {
  return async (
    kind: string,
    payload: Record<string, unknown>,
    error?: { message: string },
  ): Promise<{ outcome: { status: string; code?: string }; rpc: ReturnType<typeof vi.fn> }> => {
    const scoped = caller(error ?? null);
    const session = new SyncSession(scoped.client, service(), options.owner);
    const outcome = await session.apply({
      clientMutationId: `${kind}-1`,
      kind,
      groupId: options.groupId,
      seq: 1,
      clientCreatedAt: options.at,
      payload,
    } as never);
    return { outcome: outcome as { status: string; code?: string }, rpc: scoped.rpc };
  };
}
