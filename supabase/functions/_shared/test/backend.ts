/**
 * Test-only: runs an edge function's own HTTP handler over the in-memory
 * Supabase from `@waves/core/testing`, with the real supabase-js. Lives under
 * `_shared/test`, so never deployed.
 *
 * A test file that uses it must swap the SDK stub for the real one:
 *
 *   vi.mock('npm:@supabase/supabase-js@2', () => import('../_shared/test/realSupabase.ts'));
 */

import { vi } from 'vitest';

import {
  balanceRows,
  expenseRows,
  fakeSupabase,
  groupRow,
  memberRows,
  settlementRows,
  WORLD,
  type FakeSupabase,
  type TestPerson,
} from '../../../../packages/core/test/fixtures/world/index.ts';
import type { DenoServeHandler } from './setup.ts';

export * from '../../../../packages/core/test/fixtures/world/index.ts';

export const SERVICE_KEY = 'service-role-key-for-tests';

/** A session token for `person`; the fake answers `auth.getUser()` from it. */
export const sessionFor = (person: TestPerson): string => `session:${person.id}`;

/** Env and `fetch` for a deployment holding every shared group, rate limit open. */
export function edgeBackend(): FakeSupabase {
  const backend = fakeSupabase();
  vi.stubEnv('SUPABASE_URL', backend.url);
  vi.stubEnv('SUPABASE_ANON_KEY', 'anon-key');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', SERVICE_KEY);
  vi.stubGlobal('fetch', backend.fetch);
  const groups = Object.values(WORLD);
  backend.tables = {
    groups: groups.map((g) => groupRow(g)),
    group_members: groups.flatMap((g) => memberRows(g)),
    expenses: groups.flatMap((g) => expenseRows(g)),
    settlements: groups.flatMap((g) => settlementRows(g)),
    group_balances: groups.flatMap((g) => balanceRows(g)),
  };
  backend.userOf = (token) =>
    token.startsWith('session:') ? { id: token.slice('session:'.length) } : null;
  backend.rpcs.waves_rate_limit = () => ({ data: { allowed: true } });
  return backend;
}

export async function invoke(
  handler: DenoServeHandler,
  options: {
    body?: unknown;
    as?: TestPerson;
    method?: string;
    headers?: Record<string, string>;
  } = {},
) {
  const method = options.method ?? 'POST';
  const response = await handler(
    new Request('https://edge.example.test/fn', {
      method,
      headers: {
        ...(options.as ? { Authorization: `Bearer ${sessionFor(options.as)}` } : {}),
        ...options.headers,
      },
      ...(method === 'GET' || options.body === undefined
        ? {}
        : {
            body: typeof options.body === 'string' ? options.body : JSON.stringify(options.body),
          }),
    }),
  );
  const text = await response.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    /* an HTML page */
  }
  // deno-lint-ignore no-explicit-any
  return { status: response.status, text, body: body as any };
}
