/** The api stub has no edge functions; the sync provider posts through one. */
export async function stubSyncFunction(
  answer: (body: Record<string, unknown>) => unknown = () => ({
    outcomes: [],
    changes: [],
    cursors: {},
  }),
): Promise<Record<string, unknown>[]> {
  const sent: Record<string, unknown>[] = [];
  const { supabase } = (await import('@/lib/waves')) as unknown as {
    supabase: Record<string, unknown>;
  };
  supabase.functions = {
    invoke: async (_name: string, init: { body: Record<string, unknown> }) => {
      sent.push(init.body);
      try {
        return { data: answer(init.body), error: null };
      } catch (error) {
        return { data: null, error };
      }
    },
  };
  return sent;
}
