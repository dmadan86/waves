/** business-ota: the real entry points of both apps against one fake Cloudflare account that holds both buckets. */

import { createSign, createVerify, generateKeyPairSync } from 'node:crypto';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** One Cloudflare account: what was read, with which key, and how it answers. */
const r2 = vi.hoisted(() => ({
  objects: new Map<string, string>(),
  read: [] as string[],
  keys: new Set<string>(),
  options: [] as { retries?: number }[],
  status: 0,
  hangs: false,
}));
vi.mock('npm:aws4fetch@1', () => ({
  AwsClient: class {
    constructor(readonly options: { accessKeyId: string; retries?: number }) {}
    fetch(url: string, init?: { signal?: AbortSignal }): Promise<Response> {
      const { host, pathname } = new URL(url);
      r2.read.push(pathname);
      r2.keys.add(`${host.split('.')[0]} ${this.options.accessKeyId}`);
      r2.options.push(this.options);
      if (r2.hangs)
        return new Promise((_, reject) =>
          init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason)),
        );
      const body = r2.objects.get(pathname);
      const status = r2.status || (body === undefined ? 404 : 200);
      return Promise.resolve(new Response(status === 200 ? body : '', { status }));
    }
  },
}));
vi.mock('npm:@supabase/supabase-js@2', () => import('../_shared/test/realSupabase.ts'));
// Loaded only for a crash, and slow to load.
const reportEdgeError = vi.hoisted(() => vi.fn());
vi.mock('../_shared/observability.ts', () => ({ reportEdgeError, flushReports: async () => {} }));

import { edgeBackend, type FakeSupabase } from '../_shared/test/backend.ts';
import { lastServeHandler } from '../_shared/test/setup.ts';
import { NO_UPDATE_DIRECTIVE } from '../ota/handler.ts';
import { READ_TIMEOUT_MS } from './bucket.ts';

await import('../ota/index.ts');
const personal = lastServeHandler();
await import('./index.ts');
const business = lastServeHandler();

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const sign = (text: string) => createSign('RSA-SHA256').update(text).sign(privateKey, 'base64');

const { objects } = r2;
function publish(bucket: string, runtime: string, channel: string, id: string): string {
  const dir = `/${bucket}/ota/${runtime}/${channel}/android`;
  // Odd spacing on purpose: the bytes that were signed must arrive as they are.
  const manifest = `{ "id": "${id}",  "from": "${bucket} ${runtime} ${channel}" }`;
  objects.set(`${dir}/latest.json`, JSON.stringify({ updateId: id }));
  objects.set(`${dir}/${id}/manifest.json`, manifest);
  objects.set(`${dir}/${id}/manifest.sig`, sign(manifest));
  objects.set(`${dir}/directive.sig`, sign(NO_UPDATE_DIRECTIVE));
  return manifest;
}
const id = (n: number) => `${n}1111111-2222-4333-8444-555555555555`;
const LIVE = publish('biz-ota', 'business-1', 'production', id(1));
const PREVIEW = publish('biz-ota', 'business-1', 'preview', id(2));
// Published into the wrong bucket by mistake, in both directions.
publish('biz-ota', 'native-8', 'production', id(3));
publish('waves-ota', 'business-1', 'production', id(4));
const WAVES = publish('waves-ota', 'native-8', 'production', id(5));

const SETTINGS = {
  BUSINESS_OTA_R2_ACCOUNT_ID: 'biz-account',
  BUSINESS_OTA_R2_BUCKET: 'biz-ota',
  BUSINESS_OTA_READ_ACCESS_KEY_ID: 'biz-read-key',
  BUSINESS_OTA_READ_SECRET_ACCESS_KEY: 'biz-read-secret',
};

let backend: FakeSupabase;
let read: string[];
let logged: () => string;
beforeEach(() => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  logged = () => log.mock.calls.map((line) => line.join(' ')).join('\n');
  backend = edgeBackend();
  for (const name of ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'])
    vi.stubEnv(name, name.toLowerCase());
  vi.stubEnv('R2_BUCKET', 'waves-photos');
  vi.stubEnv('OTA_R2_BUCKET', 'waves-ota');
  for (const [name, value] of Object.entries(SETTINGS)) vi.stubEnv(name, value);
  read = r2.read = [];
  r2.keys.clear();
  r2.options = [];
  r2.status = 0;
  r2.hangs = false;
  reportEdgeError.mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function ask(app: typeof business, headers: Record<string, string> = {}, query = '') {
  const response = await app(
    new Request(`https://x.test/functions/v1/ota${query}`, {
      headers: {
        'expo-protocol-version': '1',
        'expo-platform': 'android',
        'expo-channel-name': 'production',
        'expo-expect-signature': 'sig',
        'eas-client-id': 'phone-1',
        ...(query ? {} : { 'expo-runtime-version': 'business-1' }),
        ...headers,
      },
    }),
  );
  const text = await response.text();
  return {
    status: response.status,
    type: /name="(manifest|directive)"/.exec(text)?.[1],
    signature: /expo-signature: sig="([^"]+)"/.exec(text)?.[1],
    content: text.split('\r\n\r\n')[1]?.split('\r\n--')[0],
  };
}

describe('business-ota', () => {
  it('serves the signed manifest unchanged, from its own bucket with its own key', async () => {
    const answer = await ask(business);
    expect(answer).toMatchObject({ status: 200, type: 'manifest', content: LIVE });
    expect(
      createVerify('RSA-SHA256').update(LIVE).verify(publicKey, answer.signature!, 'base64'),
    ).toBe(true);
    expect(read.length).toBe(3);
    expect(read.filter((path) => !path.startsWith('/biz-ota/ota/business-1/'))).toEqual([]);
    expect([...r2.keys]).toEqual(['biz-account biz-read-key']);
  });

  it('keeps preview and production apart', async () => {
    expect((await ask(business, { 'expo-channel-name': 'preview' })).content).toBe(PREVIEW);
    expect(read.filter((path) => !path.includes('/preview/'))).toEqual([]);
    expect((await ask(business, { 'expo-channel-name': 'other' })).status).toBe(204);
  });

  it('says so, signed, when the phone already has the update', async () => {
    const answer = await ask(business, { 'expo-current-update-id': id(1) });
    expect(answer).toMatchObject({ type: 'directive', content: NO_UPDATE_DIRECTIVE });
    expect(answer.signature).toBe(sign(NO_UPDATE_DIRECTIVE));
  });

  it.each(['native-8', '1.3.1', 'xbusiness-1', 'Business-1'])(
    'has nothing for runtime %s, and does not look',
    async (runtime) => {
      expect((await ask(business, { 'expo-runtime-version': runtime })).status).toBe(204);
      expect((await ask(business, {}, `?runtime-version=${runtime}`)).status).toBe(204);
      expect(read).toEqual([]);
    },
  );

  it.each(Object.keys(SETTINGS))(
    'has no update without %s, says which, and does not look',
    async (name) => {
      for (const value of [undefined, '']) {
        vi.stubEnv(name, value);
        expect((await ask(business)).status).toBe(204);
      }
      expect((await ask(business, { 'expo-protocol-version': '0' })).status).toBe(204);
      expect(read).toEqual([]);
      // One line per request, with the one name and no value, not of the settings that are there either.
      const lines = logged().split('\n');
      expect(lines).toHaveLength(3);
      for (const line of lines) {
        expect(line.match(/BUSINESS_OTA_[A-Z0-9_]+/g)).toEqual([name]);
        for (const value of Object.values(SETTINGS)) expect(line).not.toContain(value);
      }
      expect(reportEdgeError).not.toHaveBeenCalled();
    },
  );

  it('gives up on a bucket that does not answer', async () => {
    r2.hangs = true;
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => {
      const stop = new AbortController();
      setTimeout(() => stop.abort(new DOMException('timed out', 'TimeoutError')), 20);
      return stop.signal;
    });
    expect((await ask(business)).status).toBe(500);
    expect(read).toHaveLength(1);
    // One limit for the whole request, and no retries inside the client that would outlast it.
    expect(timeout.mock.calls).toEqual([[READ_TIMEOUT_MS]]);
    expect(READ_TIMEOUT_MS).toBeLessThan(10_000); // the app's own network limit
    expect(r2.options.map((o) => o.retries)).toEqual([0]);
  });

  it('answers a failed read with an error, never with the other bucket', async () => {
    r2.status = 403;
    expect((await ask(business)).status).toBe(500);
    expect(read).toEqual(['/biz-ota/ota/business-1/production/android/latest.json']);
    // The report names the app: the shared handler calls both of them `ota`.
    expect(String(reportEdgeError.mock.calls[0]![0])).toContain('Business OTA');
  });

  it('records no check-in and touches no table', async () => {
    await ask(business);
    expect(backend.calls).toEqual([]);
  });
});

describe('ota, for personal Waves', () => {
  it('reads its own bucket and records the check-in, as before', async () => {
    const answer = await ask(personal, { 'expo-runtime-version': 'native-8' });
    expect(answer).toMatchObject({ status: 200, type: 'manifest', content: WAVES });
    expect(read.filter((path) => !path.startsWith('/waves-ota/'))).toEqual([]);
    expect([...r2.keys]).toEqual(['r2_account_id r2_access_key_id']);
    await vi.waitFor(() =>
      expect(backend.calls.map((call) => call.name)).toEqual(['waves_record_ota_checkin']),
    );
  });

  it('still falls back to the photo bucket, and never to the one of Business', async () => {
    vi.stubEnv('OTA_R2_BUCKET', undefined);
    expect((await ask(personal, { 'expo-runtime-version': 'native-8' })).status).toBe(204);
    expect(read.length).toBeGreaterThan(0);
    expect(read.filter((path) => !path.startsWith('/waves-photos/'))).toEqual([]);
  });
});
