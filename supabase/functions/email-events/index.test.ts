/** Delivery reports from Resend: a forged one could stop somebody's mail, so nothing unsigned counts. */

import { createHmac } from 'node:crypto';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('npm:@supabase/supabase-js@2', () => import('../_shared/test/realSupabase.ts'));

import { edgeBackend, invoke, PEOPLE, type FakeSupabase } from '../_shared/test/backend.ts';
import { lastServeHandler } from '../_shared/test/setup.ts';
import './index.ts';

const handler = lastServeHandler();
const KEY = Buffer.from('a webhook signing key').toString('base64');
const bounce = {
  type: 'email.bounced',
  data: { email_id: 'msg_1', to: [PEOPLE.tomas.email], bounce: { type: 'Permanent' } },
};

let backend: FakeSupabase;
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  backend = edgeBackend();
  vi.stubEnv('RESEND_WEBHOOK_SECRET', `whsec_${KEY}`);
  backend.rpcs.waves_record_email_event = () => ({ data: { suppressed: true } });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function signed(body: string, ageSeconds = 0) {
  const timestamp = String(Math.floor(Date.now() / 1000) - ageSeconds);
  const signature = createHmac('sha256', Buffer.from(KEY, 'base64'))
    .update(`evt_1.${timestamp}.${body}`)
    .digest('base64');
  return {
    'svix-id': 'evt_1',
    'svix-timestamp': timestamp,
    'svix-signature': `v1,${signature}`,
  };
}
const recorded = () => backend.callsTo('waves_record_email_event').map((c) => c.body);

it('records a signed bounce under its short name', async () => {
  const body = JSON.stringify(bounce);
  const { status, body: answer } = await invoke(handler, { body, headers: signed(body) });
  expect(status).toBe(200);
  expect(answer).toEqual({ ok: true, suppressed: true });
  expect(recorded()).toEqual([
    {
      p_resend_email_id: 'msg_1',
      p_event: 'bounced',
      p_address: PEOPLE.tomas.email,
      p_payload: bounce,
    },
  ]);
});

it('records nothing unsigned, altered or replayed later', async () => {
  const body = JSON.stringify(bounce);
  const altered = JSON.stringify({ ...bounce, data: { ...bounce.data, to: [PEOPLE.lena.email] } });
  expect((await invoke(handler, { body })).status).toBe(401);
  expect((await invoke(handler, { body: altered, headers: signed(body) })).status).toBe(401);
  expect((await invoke(handler, { body, headers: signed(body, 3600) })).status).toBe(401);
  expect(recorded()).toEqual([]);
});

it('refuses everything until a secret is set', async () => {
  vi.stubEnv('RESEND_WEBHOOK_SECRET', '');
  const body = JSON.stringify(bounce);
  expect((await invoke(handler, { body, headers: signed(body) })).status).toBe(500);
  expect(recorded()).toEqual([]);
});

it('accepts an event it has no use for, and asks for a retry when it could not record one', async () => {
  const other = JSON.stringify({ type: 'domain.updated', data: {} });
  const ignored = await invoke(handler, { body: other, headers: signed(other) });
  expect(ignored.body).toEqual({ ignored: true });

  backend.rpcs.waves_record_email_event = () => ({ error: { message: 'db is away' } });
  const body = JSON.stringify(bounce);
  const failed = await invoke(handler, { body, headers: signed(body) });
  expect(failed.status).toBe(500);
  expect(failed.text).not.toContain('db is away');
});
