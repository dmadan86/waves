/**
 * The developer API over an in-memory Waves.
 *
 * The app, the token checks and supabase-js are the real ones; only `fetch` is
 * replaced, so what a test sees of a query or a refusal is what PostgREST gets
 * and gives.
 */

import { vi } from 'vitest';

import {
  balanceRows,
  expenseRows,
  fakeSupabase,
  groupRow,
  memberRows,
  PEOPLE,
  profileRow,
  settlementRows,
  WORLD,
  type FakeSupabase,
} from '@waves/core/testing';

import { createApp } from '../src/app';
import { CredentialKind, mintCredential } from '../src/server/credentials';
import { SCOPES } from '../src/server/scopes';

export const TOKEN_SECRET = 't'.repeat(40);
/** Who the token and the session belong to. */
export const ME = PEOPLE.aiko;
export const SESSION = 'session-of-aiko';

export function stubDeployment(): void {
  vi.stubEnv('WAVES_API_SUPABASE_URL', 'https://backend.example.test');
  vi.stubEnv('WAVES_API_SUPABASE_ANON_KEY', 'anon');
  vi.stubEnv('WAVES_API_JWT_SECRET', 'j'.repeat(40));
  vi.stubEnv('WAVES_API_TOKEN_SECRET', TOKEN_SECRET);
  vi.stubEnv('WAVES_API_WEB_URL', 'https://web.example.test');
  vi.stubEnv('WAVES_API_ALLOWED_ORIGINS', 'https://web.example.test');
}

export function developerApi(options: { scopes?: readonly string[] } = {}) {
  stubDeployment();
  const backend: FakeSupabase = fakeSupabase();
  vi.stubGlobal('fetch', backend.fetch);

  const worlds = Object.values(WORLD);
  backend.tables = {
    groups: worlds.map((g) => groupRow(g)),
    group_members: worlds.flatMap((g) => memberRows(g)),
    expenses: worlds.flatMap((g) => expenseRows(g)),
    settlements: worlds.flatMap((g) => settlementRows(g)),
    group_balances: worlds.flatMap((g) => balanceRows(g)),
    profiles: Object.values(PEOPLE).map((person) => profileRow(person)),
  };
  backend.userOf = (token) => (token === SESSION ? { id: ME.id, aud: 'authenticated' } : null);
  backend.rpcs.waves_api_authorize_call = () => ({
    data: {
      allowed: true,
      profileId: ME.id,
      appId: null,
      scopes: options.scopes ?? SCOPES,
      limit: 100,
      remaining: 99,
      retryAfter: 0,
      resetAt: new Date(Date.now() + 60_000).toISOString(),
    },
  });

  const credential = mintCredential(TOKEN_SECRET, CredentialKind.Personal, ME.id);
  const app = createApp();

  const call = async (
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ) => {
    const response = await app.request(path, {
      method,
      headers: {
        authorization: `Bearer ${path.startsWith('/v1') ? credential.token : SESSION}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    return {
      status: response.status,
      headers: response.headers,
      text,
      body: (text ? JSON.parse(text) : null) as any,
    };
  };
  return { app, backend, call, credential };
}

export function resetDeployment(): void {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
}
