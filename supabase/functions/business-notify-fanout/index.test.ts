/**
 * What a Waves Business mail looks like when it reaches the provider, and that the way out printed on it works. Both
 * functions run for real over the in-memory backend; only the mail provider is a stub.
 */

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('npm:@supabase/supabase-js@2', () => import('../_shared/test/realSupabase.ts'));

import { TEMPLATE_FOR_KIND } from '../_shared/core.js';
import { edgeBackend, invoke, PEOPLE, SERVICE_KEY, testUuid } from '../_shared/test/backend.ts';
import { lastServeHandler } from '../_shared/test/setup.ts';

await import('../notify-fanout/index.ts');
const personal = lastServeHandler();
await import('../email-unsubscribe/index.ts');
const unsubscribe = lastServeHandler();
await import('./index.ts');
const business = lastServeHandler();

const KINDS = Object.keys(TEMPLATE_FOR_KIND);
const COMPANY = testUuid(0xb1, 1);
const ADDRESS = PEOPLE.grace.email;

interface Mail {
  from: string;
  html: string;
  text: string;
  headers: Record<string, string>;
}
let mails: Mail[];
let backend: ReturnType<typeof edgeBackend>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout'] });
  backend = edgeBackend();
  vi.stubEnv('RESEND_API_KEY', 'key');
  vi.stubEnv('EMAIL_UNSUBSCRIBE_SECRET', 'secret');
  mails = [];
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    if (String(url).startsWith(backend.url)) return backend.fetch(url, init);
    mails.push(JSON.parse(String(init.body)) as Mail);
    return Promise.resolve(Response.json({ id: `m${mails.length}` }));
  });
  backend.rpcs.waves_claim_push_notifications = () => ({ data: [] });
  backend.rpcs.waves_claim_push_receipts = () => ({ data: [] });
  backend.rpcs.waves_finish_email = () => ({ data: 0 });
  backend.rpcs.waves_suppress_email = () => ({ data: true });
  backend.rpcs.waves_claim_email_notifications = () => ({
    data: KINDS.map((kind, i) => ({
      id: testUuid(0xc1, i + 1),
      kind,
      title: 'Stored title',
      body: 'Stored body',
      deep_link: `waves://group/${COMPANY}`,
      payload: { counterparty: 'Asha', group: 'Lead Builders', count: '3', device: 'Pixel 9' },
      locale: 'en',
      address: ADDRESS,
      group_name: 'Lead Builders',
    })),
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function run(handler: typeof business): Promise<Mail[]> {
  mails = [];
  const running = invoke(handler, {
    headers: { Authorization: `Bearer ${SERVICE_KEY}` },
    body: {},
  });
  let done = false;
  void running.finally(() => (done = true));
  while (!done) await vi.advanceTimersByTimeAsync(600);
  expect((await running).body.email).toMatchObject({ sent: KINDS.length, failed: 0 });
  return mails;
}

it('comes from Waves Business at the verified address', async () => {
  for (const [setting, address] of [
    [undefined, 'hello@wavs.co.in'],
    ['"Waves" <mail@example.com>', 'mail@example.com'],
    ['mail@example.com', 'mail@example.com'],
  ] as const) {
    if (setting) vi.stubEnv('EMAIL_FROM', setting);
    const sent = await run(business);
    expect(new Set(sent.map((m) => m.from))).toEqual(new Set([`Waves Business <${address}>`]));
  }
});

it('never links to the Waves site, whatever EMAIL_WEB_URL says', async () => {
  vi.stubEnv('EMAIL_WEB_URL', 'https://personal.example');
  for (const setting of [undefined, '', '  ']) {
    if (setting !== undefined) vi.stubEnv('BUSINESS_EMAIL_WEB_URL', setting);
    for (const mail of await run(business))
      expect(mail.html + mail.text).not.toMatch(/personal\.example|app\.wavs|waves:\/\//);
  }
});

it('links to its own site once there is one', async () => {
  vi.stubEnv('BUSINESS_EMAIL_WEB_URL', 'https://business.example');
  for (const mail of await run(business))
    expect(mail.html).toContain(`href="https://business.example/g/${COMPANY}"`);
});

it('leaves the sender and links of Waves as they were', async () => {
  vi.stubEnv('BUSINESS_EMAIL_WEB_URL', 'https://business.example');
  for (const mail of await run(personal)) {
    expect(mail.from).toBe('Waves <hello@wavs.co.in>');
    expect(mail.html).toContain(`href="https://app.wavs.co.in/g/${COMPANY}"`);
    expect(mail.html + mail.text).not.toMatch(/Waves Business|business\.example/);
  }
});

it('can be unsubscribed from: by the mail client, and with what the page is given', async () => {
  vi.stubEnv('BUSINESS_EMAIL_WEB_URL', 'https://business.example');
  const [mail] = await run(business);
  const oneClick = /<([^>]+)>/.exec(mail!.headers['List-Unsubscribe']!)![1]!;
  const page = new URL(/https:\/\/business\.example\/unsubscribe\?\S+/.exec(mail!.text)![0]);
  const post = (url: string, body: string) =>
    unsubscribe(
      new Request(url, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body,
      }),
    );
  expect((await post(oneClick, 'List-Unsubscribe=One-Click')).status).toBe(200);
  expect((await post(oneClick.split('?')[0]!, page.search.slice(1))).status).toBe(200);
  // The shared list, in `public`: business.waves_claim_email_notifications reads it too.
  expect(backend.callsTo('waves_suppress_email').map((c) => c.body)).toEqual([
    expect.objectContaining({ p_address: ADDRESS, p_reason: 'unsubscribed' }),
    expect.objectContaining({ p_address: ADDRESS, p_reason: 'unsubscribed' }),
  ]);
});
