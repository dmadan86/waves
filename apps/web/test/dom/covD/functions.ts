/**
 * The harness's supabase stub has no `functions`; these tests need the edge
 * function calls (sync, parse-statement, spending-ask). One handler per name.
 */
export const fns = {
  handlers: {} as Record<string, (body: Record<string, unknown>) => unknown>,
  calls: [] as { name: string; body: Record<string, unknown> }[],
  reset() {
    this.handlers = {};
    this.calls = [];
  },
};

export async function installFunctions(): Promise<void> {
  const mod = (await import('../../../src/lib/waves')) as unknown as {
    supabase: Record<string, unknown>;
  };
  mod.supabase.functions = {
    invoke: async (name: string, options: { body?: Record<string, unknown> } = {}) => {
      fns.calls.push({ name, body: options.body ?? {} });
      const h = fns.handlers[name.split('?')[0]!];
      if (!h) return { data: { outcomes: [], changes: [], cursors: {} }, error: null };
      return h(options.body ?? {});
    },
  };
}

/** A sync answer that applies every mutation it was sent, plus `changes`. */
export function syncOk(changes: unknown[] = [], extra: Record<string, unknown> = {}) {
  return (body: Record<string, unknown>) => ({
    data: {
      outcomes: ((body.mutations as { clientMutationId: string }[]) ?? []).map((m) => ({
        clientMutationId: m.clientMutationId,
        status: 'applied',
      })),
      changes,
      cursors: {},
      ...extra,
    },
    error: null,
  });
}
