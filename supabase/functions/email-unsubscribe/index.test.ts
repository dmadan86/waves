/**
 * Unsubscribe: a link anybody can open, so opening it must change nothing (mail
 * scanners open every link) and it must not reveal who is on Waves.
 */

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('npm:@supabase/supabase-js@2', () => import('../_shared/test/realSupabase.ts'));

import { signUnsubscribe } from '../_shared/core.js';
import { edgeBackend, PEOPLE, type FakeSupabase } from '../_shared/test/backend.ts';
import { lastServeHandler } from '../_shared/test/setup.ts';
import './index.ts';

const handler = lastServeHandler();
const SECRET = 'unsubscribe-secret';
const ADDRESS = PEOPLE.grace.email;

let backend: FakeSupabase;
beforeEach(() => {
  backend = edgeBackend();
  vi.stubEnv('EMAIL_UNSUBSCRIBE_SECRET', SECRET);
  backend.rpcs.waves_suppress_email = () => ({ data: null });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const link = async (address = ADDRESS, sig?: string) =>
  `https://edge.example.test/u?${new URLSearchParams({
    address,
    sig: sig ?? (await signUnsubscribe(address, SECRET)),
  })}`;
const suppressed = () => backend.callsTo('waves_suppress_email').map((c) => c.body);

it('only asks when the link is opened', async () => {
  const response = await handler(new Request(await link()));
  expect(response.status).toBe(200);
  expect(await response.text()).toContain('<form method="post">');
  expect(suppressed()).toEqual([]);
});

it('stops the mail on a one-click POST, whatever the case of the address', async () => {
  const signature = await signUnsubscribe(ADDRESS, SECRET);
  const response = await handler(
    new Request(await link(ADDRESS.toUpperCase(), signature), {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'List-Unsubscribe=One-Click',
    }),
  );
  expect(await response.json()).toEqual({ ok: true });
  expect(suppressed()).toEqual([
    expect.objectContaining({ p_address: ADDRESS, p_reason: 'unsubscribed' }),
  ]);
});

it('takes the address and signature from its own form', async () => {
  const response = await handler(
    new Request('https://edge.example.test/u', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'text/html' },
      body: new URLSearchParams({ address: ADDRESS, sig: await signUnsubscribe(ADDRESS, SECRET) }),
    }),
  );
  expect(await response.text()).toContain('Done');
  expect(suppressed()).toHaveLength(1);
});

it('will not let one person unsubscribe another', async () => {
  const mine = await signUnsubscribe(PEOPLE.maya.email, SECRET);
  const post = await handler(new Request(await link(ADDRESS, mine), { method: 'POST' }));
  expect(post.status).toBe(400);
  const opened = await handler(new Request(await link(ADDRESS, mine)));
  expect(opened.status).toBe(200);
  expect(await opened.text()).not.toContain(ADDRESS);
  expect(suppressed()).toEqual([]);
});

it('escapes an address it shows', async () => {
  const nasty = '"><script>alert(1)</script>@example.com';
  const page = await (await handler(new Request(await link(nasty)))).text();
  expect(page).toContain('&lt;script&gt;');
  expect(page).not.toContain('<script>');
});

it('refuses a body far bigger than a form', async () => {
  const response = await handler(
    new Request(await link(), {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: `address=${'a'.repeat(9_000)}`,
    }),
  );
  expect(response.status).toBe(413);
  expect(suppressed()).toEqual([]);
});
