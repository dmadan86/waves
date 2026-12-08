/**
 * The two things that are true of an AI agent's write and not of a person's.
 *
 * An agent acts through `apps/agent-mcp` holding a real user's token, so RLS
 * and the RPC boundary already decide what it may touch — and they decide it
 * correctly. What they do not decide is *how much* (a person mistypes an amount
 * once and sees it; a model mistypes it and retries) or leave any trace that
 * the write was not made by hand.
 *
 * Both hang off one fact: a token minted for a third-party client through
 * Supabase's OAuth 2.1 server carries a `client_id` claim, and one minted for
 * the app does not. The claim is read *in the database*, from the verified JWT
 * — see `waves_agent_client_id`. Nothing here decides who the caller is, which
 * is why nothing here can be tricked about it. Both calls go through the caller
 * client, never the service one: with the service role there is no user token
 * to read, so the ceiling would silently never apply.
 *
 * For the app itself both functions are no-ops, which is what lets this ship
 * before the OAuth server is switched on.
 */

import { HttpError, type SupabaseClient } from './auth.ts';

/**
 * Refuse a write that is beyond what an assistant may do — too large on its
 * own, or enough to take the day past its total.
 *
 * The database raises `AGENT_CAP_SINGLE` / `AGENT_CAP_DAILY`; both become a 403
 * carrying that code, because a model reading "forbidden" learns nothing and a
 * model reading the code can tell the person which limit it hit.
 */
export async function assertAgentCap(
  caller: SupabaseClient,
  amountMinor: bigint | null,
  currency: string,
): Promise<void> {
  if (amountMinor === null) return;
  // Caps are per currency: 5,000,000 minor units is not the same sum in rupees and in dollars.
  const { error } = await caller.rpc('waves_assert_agent_cap', {
    p_amount_minor: amountMinor.toString(),
    p_currency: currency,
  });
  if (!error) return;
  const code = /\b(AGENT_CAP_[A-Z]+)\b/.exec(error.message)?.[1];
  if (code) {
    throw new HttpError(403, code, error.message.replace(/^[A-Z_]+:\s*/, ''));
  }
  throw new HttpError(500, 'AGENT_CAP_CHECK_FAILED', error.message);
}

/**
 * The `client_id` claim of the request's bearer token, or null for the app. Only call it after
 * `auth.getUser()` has verified the token: this decodes the payload, it does not check a signature.
 */
export function agentClientIdFromRequest(request: Request): string | null {
  try {
    const token = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
    const b64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const id = JSON.parse(atob(b64)).client_id;
    return typeof id === 'string' && id !== '' ? id : null;
  } catch {
    return null;
  }
}

/**
 * `/sync` applies mutations with the service role, so none of the database's assistant limits (view-only, caps,
 * audit) see them. An assistant must write through `expense-write` (and the MCP tools); a pull with no
 * mutations is harmless and stays allowed. Call after the token is verified.
 */
export function assertNoAgentMutations(request: Request, mutationCount: number): void {
  if (mutationCount > 0 && agentClientIdFromRequest(request)) {
    throw new HttpError(
      403,
      'AGENT_USE_EXPENSE_WRITE',
      'Assistants cannot write through sync. Use the assistant tools or expense-write.',
    );
  }
}

export type AgentWriteCheck = { ok: true } | { ok: false; code: string; message: string };

/**
 * May this caller write at all, through a function that uses the service role? The database's view-only trigger
 * and company gate only see the caller's own connection, so a service-role write must ask first. Always ok for the
 * app (no `client_id`): both RPCs say so themselves. Fails closed when the database cannot answer.
 */
export async function checkAgentMayWrite(
  caller: SupabaseClient,
  groupId?: string | null,
): Promise<AgentWriteCheck> {
  const failed = {
    ok: false,
    code: 'AGENT_CHECK_FAILED',
    message: 'Could not check assistant access',
  } as const;
  const readOnly = await caller.rpc('waves_agent_is_read_only');
  if (readOnly.error) return failed;
  if (readOnly.data === true) {
    return {
      ok: false,
      code: 'READ_ONLY_CONNECTION',
      message: 'This assistant was set to view only',
    };
  }
  if (groupId) {
    const allowed = await caller.rpc('waves_company_agent_allowed', { p_group_id: groupId });
    if (allowed.error) return failed;
    if (allowed.data !== true) {
      return {
        ok: false,
        code: 'COMPANY_AGENT_NOT_ALLOWED',
        message: 'This assistant is not allowed to act on this business',
      };
    }
  }
  return { ok: true };
}

/** Throwing form of {@link checkAgentMayWrite}: 403 with the refusal code (500 if the check itself failed). */
export async function assertAgentMayWrite(
  caller: SupabaseClient,
  groupId?: string | null,
): Promise<void> {
  const check = await checkAgentMayWrite(caller, groupId);
  if (check.ok) return;
  throw new HttpError(check.code === 'AGENT_CHECK_FAILED' ? 500 : 403, check.code, check.message);
}

/**
 * Check the caps and record the write in one transaction, BEFORE the write. Returns the reservation id (null for
 * the app). Any failure refuses the write: AGENT_CAP_* become a 403 with that code. Pair with
 * {@link finishAgentWrite} once the write has happened (or failed).
 */
export async function reserveAgentWrite(
  caller: SupabaseClient,
  entry: {
    action: string;
    groupId?: string | null;
    objectId?: string | null;
    amountMinor?: bigint | null;
    currency?: string | null;
  },
): Promise<string | null> {
  const { data, error } = await caller.rpc('waves_agent_reserve_write', {
    p_action: entry.action,
    p_group_id: entry.groupId ?? null,
    p_object_id: entry.objectId ?? null,
    p_amount_minor: entry.amountMinor == null ? null : entry.amountMinor.toString(),
    p_currency: entry.currency ?? null,
  });
  if (!error) return (data as string | null) ?? null;
  const code = /\b(AGENT_CAP_[A-Z]+)\b/.exec(error.message)?.[1];
  if (code) throw new HttpError(403, code, error.message.replace(/^[A-Z_]+:\s*/, ''));
  throw new HttpError(500, 'AGENT_CAP_CHECK_FAILED', error.message);
}

/**
 * Settle a reservation: `action` relabels it (expense.add vs expense.edit), `null` releases it because nothing was
 * written. Swallowed on failure: the write has already happened and the reservation row exists either way.
 */
export async function finishAgentWrite(
  service: SupabaseClient,
  profileId: string,
  reservationId: string | null,
  action: string | null,
  objectId?: string | null,
): Promise<void> {
  if (!reservationId) return;
  try {
    // Service role only: the function trusts p_profile_id, so pass the verified caller's id, never a request field.
    await service.rpc('waves_agent_finish_write', {
      p_profile_id: profileId,
      p_id: reservationId,
      p_action: action,
      p_object_id: objectId ?? null,
    });
  } catch {
    // Deliberately silent — see above.
  }
}

/**
 * Note that an agent did this, so the person can see it later and decide
 * whether they want that client to keep acting for them.
 *
 * A failure here is swallowed on purpose. The write it describes has already
 * happened; refusing the response because the note could not be filed would
 * turn a bookkeeping problem into a caller that retries and writes it twice.
 */
export async function recordAgentWrite(
  caller: SupabaseClient,
  entry: {
    action: string;
    groupId?: string | null;
    objectId?: string | null;
    amountMinor?: bigint | null;
    currency?: string | null;
  },
): Promise<void> {
  try {
    await caller.rpc('waves_record_agent_write', {
      p_action: entry.action,
      p_group_id: entry.groupId ?? null,
      p_object_id: entry.objectId ?? null,
      p_amount_minor:
        entry.amountMinor === null || entry.amountMinor === undefined
          ? null
          : entry.amountMinor.toString(),
      p_currency: entry.currency ?? null,
    });
  } catch {
    // Deliberately silent — see above.
  }
}
