/**
 * The first thing a remote MCP request does after the token is proven real: count it against this connection's limit
 * and learn whether the person made it view-only. One database round trip (`waves_agent_session`); the counting and the
 * flag live in Postgres so they hold across serverless instances and cannot be set by the assistant itself.
 */

import type { SupabaseClient } from '@supabase/supabase-js';

export type AgentSession =
  | { ok: true; readOnly: boolean }
  | { ok: false; status: 429 | 503; retryAfter: number; message: string };

export async function checkAgentSession(supabase: SupabaseClient): Promise<AgentSession> {
  const { data, error } = await supabase.rpc('waves_agent_session');
  const d = data as { allowed?: boolean; readOnly?: boolean; retryAfter?: number } | null;
  // Fail closed: a limit and a view-only switch that silently stop working are worse than a brief refusal.
  if (error || !d) {
    return {
      ok: false,
      status: 503,
      retryAfter: 5,
      message: 'Waves is busy. Try again in a moment.',
    };
  }
  if (!d.allowed) {
    const retryAfter = Math.max(Number(d.retryAfter) || 1, 1);
    return {
      ok: false,
      status: 429,
      retryAfter,
      message: `Too many requests from this connection. Wait ${retryAfter} seconds and try again.`,
    };
  }
  return { ok: true, readOnly: Boolean(d.readOnly) };
}

/** The refusal for a connection that is over its limit: HTTP 429 with a JSON-RPC error a client can show. */
export function refusalResponse(session: Extract<AgentSession, { ok: false }>): Response {
  return new Response(
    JSON.stringify({
      jsonrpc: '2.0',
      error: { code: -32029, message: session.message, data: { retryAfter: session.retryAfter } },
      id: null,
    }),
    {
      status: session.status,
      headers: { 'Content-Type': 'application/json', 'Retry-After': String(session.retryAfter) },
    },
  );
}
