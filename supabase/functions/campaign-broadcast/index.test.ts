/**
 * Bulk mail, one run at a time. What must hold: nobody is mailed twice for one
 * send, a busy provider is a retry and not a lost person, a bad address is not
 * retried for ever, and a run stops at its limit.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('npm:@supabase/supabase-js@2', () => import('../_shared/test/realSupabase.ts'));

import { sendAuthEmail } from '../_shared/email.ts';
import {
  edgeBackend,
  invoke,
  PEOPLE,
  SERVICE_KEY,
  testUuid,
  type FakeSupabase,
} from '../_shared/test/backend.ts';
import { lastServeHandler } from '../_shared/test/setup.ts';
import './index.ts';

const handler = lastServeHandler();
const CAMPAIGN = testUuid(0x71, 1);
const people = Object.values(PEOPLE);

let backend: FakeSupabase;
let queue: number;
let mails: { url: string; headers: Headers; body: Record<string, unknown> }[];
let provider: (mail: number) => Response;
beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  backend = edgeBackend();
  vi.stubEnv('RESEND_API_KEY', 'resend-key');
  vi.stubEnv('EMAIL_UNSUBSCRIBE_SECRET', 'secret');
  mails = [];
  provider = (n) => Response.json({ id: `msg_${n}` });
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    if (String(url).startsWith(backend.url)) return backend.fetch(url, init);
    mails.push({
      url,
      headers: new Headers(init.headers),
      body: JSON.parse(String(init.body)),
    });
    return Promise.resolve(provider(mails.length));
  });
  queue = 0;
  let next = 0;
  backend.rpcs.waves_claim_campaign_emails = ({ p_limit }) => {
    const take = Math.min(queue, Number(p_limit));
    queue -= take;
    return {
      data: Array.from({ length: take }, () => {
        const person = people[next % people.length]!;
        next += 1;
        return {
          send_id: testUuid(0x72, next),
          address: person.email,
          locale: person.locale,
          title: 'Settle up before the holidays',
          body: 'A short note.',
          cta_label: 'Open Waves',
          promo_code: null,
        };
      }),
    };
  };
  backend.rpcs.waves_finish_campaign_emails = () => ({ data: null });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function broadcast(body: unknown = { campaign_id: CAMPAIGN }) {
  const running = invoke(handler, { headers: { Authorization: `Bearer ${SERVICE_KEY}` }, body });
  let done = false;
  void running.finally(() => (done = true));
  while (!done) await vi.advanceTimersByTimeAsync(600);
  return running;
}
const finished = () =>
  backend
    .callsTo('waves_finish_campaign_emails')
    .flatMap((c) => (c.body as { p_results: { status: string }[] }).p_results);

it('mails each person once, with a key the provider can recognise and a way out', async () => {
  queue = 3;
  const { body } = await broadcast();
  expect(body).toEqual({ campaign_id: CAMPAIGN, sent: 3, failed: 0, retry: 0, more: false });
  expect(mails.map((m) => m.headers.get('idempotency-key'))).toEqual([
    testUuid(0x72, 1),
    testUuid(0x72, 2),
    testUuid(0x72, 3),
  ]);
  expect(mails.map((m) => m.body.to)).toEqual(people.slice(0, 3).map((p) => [p.email]));
  const headers = mails[0]!.body.headers as Record<string, string>;
  expect(headers['List-Unsubscribe']).toContain('/functions/v1/email-unsubscribe');
  expect(headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
});

it('retries a busy provider and gives up on a refused address', async () => {
  queue = 4;
  provider = (n) => {
    if (n === 1) return Response.json({ message: 'slow down' }, { status: 429 });
    if (n === 2) return Response.json({ message: 'bad address' }, { status: 422 });
    if (n === 3) throw new TypeError('network');
    return Response.json({ id: 'msg_4' });
  };
  const { body } = await broadcast();
  expect(body).toMatchObject({ sent: 1, failed: 1, retry: 2 });
  expect(finished().map((r) => r.status)).toEqual(['retry', 'failed', 'retry', 'sent']);
});

it('stops at 150 and says there is more', async () => {
  queue = 160;
  const { body } = await broadcast();
  expect(body).toMatchObject({ sent: 150, more: true });
  expect(queue).toBe(10);
  expect(finished()).toHaveLength(150);
});

describe('who and when', () => {
  it('runs for the scheduler, for a real campaign id', async () => {
    queue = 1;
    expect((await invoke(handler, { as: PEOPLE.grace, body: {} })).status).toBe(401);
    expect((await broadcast({ campaign_id: 'all' })).status).toBe(400);
    expect(mails).toHaveLength(0);
  });

  it('sends nothing when mail is not set up, or with a provider that could double-send', async () => {
    queue = 1;
    vi.stubEnv('RESEND_API_KEY', '');
    expect((await broadcast()).body.code).toBe('EMAIL_NOT_CONFIGURED');
    vi.stubEnv('EMAIL_PROVIDER', 'sendgrid');
    vi.stubEnv('SENDGRID_API_KEY', 'sendgrid-key');
    expect((await broadcast()).status).toBe(503);
    expect(backend.callsTo('waves_claim_campaign_emails')).toHaveLength(0);
  });
});

describe('a sign-in mail through SendGrid', () => {
  const mail = {
    to: PEOPLE.kavin.email,
    subject: 'உங்கள் குறியீடு',
    html: '<p>123456</p>',
    text: '123456',
    headers: {},
    key: 'hook-1',
  };
  beforeEach(() => {
    vi.stubEnv('EMAIL_PROVIDER', 'sendgrid');
    vi.stubEnv('SENDGRID_API_KEY', 'sendgrid-key');
    vi.stubEnv('EMAIL_FROM', '"Waves" <hello@example.com>');
  });

  it('counts the empty 202 as sent, with or without an id', async () => {
    provider = () => new Response(null, { status: 202 });
    expect(await sendAuthEmail(mail)).toEqual({ ok: true, messageId: undefined });
    expect(mails[0]!.body).toMatchObject({
      from: { email: 'hello@example.com', name: 'Waves' },
      personalizations: [{ to: [{ email: mail.to }], custom_args: { waves_key: 'hook-1' } }],
      content: [{ type: 'text/plain' }, { type: 'text/html' }],
    });
  });

  it('answers with the reason instead of throwing', async () => {
    provider = () => Response.json({ errors: [{ message: 'no', field: 'from' }] }, { status: 403 });
    expect(await sendAuthEmail(mail)).toEqual({ ok: false, error: '403 from no' });
    vi.stubEnv('SENDGRID_API_KEY', '');
    expect(await sendAuthEmail(mail)).toMatchObject({ ok: false });
  });
});
