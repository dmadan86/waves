/**
 * Deleting an account: the data goes first, as the person, and the sign-in only
 * after that worked. The other order would leave data nobody can reach.
 */

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('npm:@supabase/supabase-js@2', () => import('../_shared/test/realSupabase.ts'));

import {
  edgeBackend,
  invoke,
  PEOPLE,
  SERVICE_KEY,
  sessionFor,
  testUuid,
  type FakeSupabase,
} from '../_shared/test/backend.ts';
import { lastServeHandler } from '../_shared/test/setup.ts';
import './index.ts';

const handler = lastServeHandler();
const ME = PEOPLE.fatima;

let backend: FakeSupabase;
let steps: string[];
let identityAnswer: () => Response;
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  backend = edgeBackend();
  steps = [];
  identityAnswer = () => Response.json({});
  backend.rpcs.waves_delete_my_account = (args, call) => {
    steps.push(`erase as ${call.authorization} saying ${String(args.p_feedback)}`);
    return { data: { memberships_anonymised: 3 } };
  };
  vi.stubGlobal('fetch', (input: string, init: RequestInit) => {
    const { pathname } = new URL(input);
    if (!pathname.startsWith('/auth/v1/admin/')) return backend.fetch(input, init);
    // supabase-js looks the user up before it deletes them.
    if (init.method !== 'GET')
      steps.push(`${init.method} ${pathname} as ${new Headers(init.headers).get('authorization')}`);
    return Promise.resolve(identityAnswer());
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('erases as the person, then removes their sign-in as the service', async () => {
  const { status, body } = await invoke(handler, { as: ME, body: { reason: '  moving on ' } });
  expect(status).toBe(200);
  expect(body).toEqual({ ok: true, memberships_anonymised: 3, identity_deleted: true });
  expect(steps).toEqual([
    `erase as Bearer ${sessionFor(ME)} saying moving on`,
    `DELETE /auth/v1/admin/users/${ME.id} as Bearer ${SERVICE_KEY}`,
  ]);
});

it('needs no reason', async () => {
  expect((await invoke(handler, { as: ME })).status).toBe(200);
  expect(steps[0]).toContain('saying null');
});

it('leaves the sign-in alone when the erasure failed', async () => {
  backend.rpcs.waves_delete_my_account = () => ({ error: { message: 'deadlock detected' } });
  const { status, body } = await invoke(handler, { as: ME });
  expect(status).toBe(500);
  expect(body.code).toBe('ERASE_FAILED');
  expect(steps).toEqual([]);
});

it('names the company that would be left without an owner', async () => {
  const company = testUuid(0xc0, 1);
  backend.rpcs.waves_delete_my_account = () => ({
    error: { message: `LAST_OWNER_COMPANY: ${company}` },
  });
  const { status, body } = await invoke(handler, { as: ME });
  expect(status).toBe(409);
  expect(body).toMatchObject({ code: 'LAST_OWNER_COMPANY', message: company });
  expect(steps).toEqual([]);
});

it('says so when only the sign-in could not be removed', async () => {
  identityAnswer = () => Response.json({ msg: 'nope' }, { status: 422 });
  const { status, body } = await invoke(handler, { as: ME });
  expect(status).toBe(500);
  expect(body.code).toBe('IDENTITY_DELETE_FAILED');
});

it('does nothing for a stranger or a GET', async () => {
  expect((await invoke(handler)).status).toBe(401);
  const forged = await invoke(handler, { headers: { Authorization: 'Bearer forged' } });
  expect(forged.status).toBe(401);
  expect((await invoke(handler, { as: ME, method: 'GET' })).status).toBe(405);
  expect(steps).toEqual([]);
});
