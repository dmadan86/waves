// Self-check (the website has no test runner):
//   node --experimental-strip-types website/tests/get-link.test.mjs
import assert from 'node:assert/strict';

import {
  appStoreUrl,
  createGetHandler,
  playUrl,
  readScan,
  resolvePlatform,
  sanitizeSlug,
} from '../src/lib/get-link.ts';

const stores = {
  android: 'https://play.google.com/store/apps/details?id=app.waves.mobile',
  ios: 'https://apps.apple.com/app/id6813446645',
};

const UA = {
  android:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36',
  iphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 16_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1',
  ipadDesktop:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  desktopChrome:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
  googlebot:
    'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
};

// --- user-agent matrix ---
assert.equal(resolvePlatform(UA.android), 'android');
assert.equal(resolvePlatform(UA.iphone), 'ios');
assert.equal(resolvePlatform('Mozilla/5.0 (iPod touch; CPU iPhone OS 15_0 like Mac OS X)'), 'ios');
assert.equal(resolvePlatform(UA.ipad), 'ios');
assert.equal(resolvePlatform(UA.ipadDesktop), 'fallback');
assert.equal(resolvePlatform(UA.desktopChrome), 'fallback');
assert.equal(resolvePlatform(UA.googlebot), 'fallback', 'a crawler is never redirected');
assert.equal(resolvePlatform(null), 'fallback');

// --- source sanitising ---
assert.equal(sanitizeSlug('Restaurant'), 'restaurant');
assert.equal(sanitizeSlug('that-one-friend'), 'that-one-friend');
assert.equal(sanitizeSlug('<script>alert(1)</script>'), 'scriptalert1script');
assert.equal(sanitizeSlug('a b_c.d&e=f'), 'abcdef');
assert.equal(sanitizeSlug('x'.repeat(60)).length, 40);
assert.equal(sanitizeSlug('!!!'), null);
assert.equal(sanitizeSlug(null), null);
const q = (s) => readScan(new URLSearchParams(s));
assert.deepEqual(q(''), { source: 'direct', campaign: null });
assert.deepEqual(q('?s=Flyer'), { source: 'flyer', campaign: null });
assert.deepEqual(q('?utm_source=instagram&campaign=Diwali_2026'), {
  source: 'instagram',
  campaign: 'diwali2026',
});
assert.equal(q('?source=college&s=flyer').source, 'college', 'source wins over its aliases');
assert.equal(q('?s=%%%').source, 'direct');

// --- Play referrer encoding ---
assert.equal(
  playUrl(stores, { source: 'restaurant', campaign: null }),
  'https://play.google.com/store/apps/details?id=app.waves.mobile&referrer=utm_source%3Drestaurant%26utm_medium%3Dqr',
);
const withCampaign = playUrl(stores, { source: 'bikers', campaign: 'goa-ride' });
assert.equal(
  new URL(withCampaign).searchParams.get('referrer'),
  'utm_source=bikers&utm_medium=qr&utm_campaign=goa-ride',
);
assert.equal(new URL(withCampaign).searchParams.get('id'), 'app.waves.mobile');

// --- App Store ct (and pt only when a provider token exists) ---
assert.equal(
  appStoreUrl(stores, { source: 'flyer', campaign: null }),
  'https://apps.apple.com/app/id6813446645?ct=flyer',
);
assert.equal(
  appStoreUrl({ ...stores, appleProviderToken: '123456' }, { source: 'flyer', campaign: null }),
  'https://apps.apple.com/app/id6813446645?pt=123456&ct=flyer',
);
assert.equal(
  appStoreUrl({ ...stores, appleProviderToken: 'nope' }, { source: 'flyer', campaign: null }),
  'https://apps.apple.com/app/id6813446645?ct=flyer',
);

// --- the handler: redirects, fallback page, headers, counting ---
function harness(env = { url: 'https://db.example', key: 'anon' }) {
  const tasks = [];
  const calls = [];
  const handle = createGetHandler({
    stores,
    schedule: (task) => tasks.push(task),
    supabase: () => env,
    fetch: async (url, init) => {
      calls.push({ url, body: JSON.parse(init.body) });
      return new Response(null, { status: 204 });
    },
  });
  return { handle, tasks, calls };
}
const req = (path, ua, extra = {}) =>
  new Request(`https://wavs.co.in${path}`, {
    headers: {
      ...(ua ? { 'user-agent': ua } : {}),
      'x-forwarded-for': '203.0.113.9',
      ...extra,
    },
  });
const headersOk = (res) => {
  assert.equal(res.headers.get('cache-control'), 'private, no-store');
  assert.equal(res.headers.get('vary'), 'User-Agent');
};

{
  const { handle, tasks, calls } = harness();
  const res = handle(req('/get?s=restaurant', UA.android, { 'x-vercel-ip-country': 'in' }));
  assert.equal(res.status, 302);
  headersOk(res);
  assert.equal(
    res.headers.get('location'),
    playUrl(stores, { source: 'restaurant', campaign: null }),
  );
  // counted after the response, never before it
  assert.equal(calls.length, 0);
  assert.equal(tasks.length, 1);
  await tasks[0]();
  assert.equal(calls[0].url, 'https://db.example/rest/v1/rpc/waves_record_page_view');
  assert.deepEqual(calls[0].body, {
    p_event: 'view',
    p_path: '/get/android',
    p_referrer_host: null,
    p_utm_source: 'restaurant',
    p_utm_medium: 'qr',
    p_utm_campaign: null,
    p_country: 'IN',
    p_device: 'mobile',
    p_locale: null,
  });
  assert.ok(!JSON.stringify(calls[0].body).includes('203.0.113.9'), 'the IP is never stored');
  // a double fire inside 5 seconds is one scan
  handle(req('/get?s=restaurant', UA.android));
  assert.equal(tasks.length, 1);
}

for (const ua of [UA.iphone, UA.ipad]) {
  const { handle, tasks } = harness();
  const res = handle(req('/get?source=College&campaign=fresher', ua));
  assert.equal(res.status, 302);
  headersOk(res);
  assert.equal(res.headers.get('location'), 'https://apps.apple.com/app/id6813446645?ct=college');
  await tasks[0]();
}

for (const [name, ua] of [
  ['ipad-desktop', UA.ipadDesktop],
  ['desktop', UA.desktopChrome],
]) {
  const { handle, tasks } = harness();
  const res = handle(req('/get?s=flyer', ua));
  assert.equal(res.status, 200, name);
  headersOk(res);
  assert.match(res.headers.get('content-type'), /^text\/html/);
  assert.match(res.headers.get('x-robots-tag'), /noindex/);
  const html = await res.text();
  assert.match(html, /<meta name="robots" content="noindex/);
  assert.ok(html.includes('href="https://apps.apple.com/app/id6813446645?ct=flyer"'), name);
  assert.ok(html.includes('referrer=utm_source%3Dflyer%26utm_medium%3Dqr'), name);
  assert.match(html, /Scan with your phone/);
  assert.match(html, /maxTouchPoints>1/, 'the touch-Mac check runs for people');
  assert.equal(tasks.length, 1, `${name} scan is counted`);
}

{
  const { handle, tasks } = harness();
  const res = handle(req('/get?s=flyer', UA.googlebot));
  assert.equal(res.status, 200);
  headersOk(res);
  const html = await res.text();
  assert.ok(!html.includes('<script'), 'crawlers get no redirect script');
  assert.equal(tasks.length, 0, 'crawlers are not counted');
}

{
  // DNT / GPC: redirected, not counted
  const { handle, tasks } = harness();
  assert.equal(handle(req('/get', UA.android, { dnt: '1' })).status, 302);
  assert.equal(handle(req('/get', UA.iphone, { 'sec-gpc': '1' })).status, 302);
  assert.equal(tasks.length, 0);
}

{
  // no database configured: still redirects, counts nothing
  const { handle, tasks } = harness({});
  assert.equal(handle(req('/get', UA.android)).status, 302);
  assert.equal(tasks.length, 0);
}

{
  // a hostile source cannot reach the page or the Location header unescaped
  const { handle } = harness();
  const res = handle(req('/get?s=%22%3E%3Cscript%3E', UA.desktopChrome));
  const html = await res.text();
  assert.ok(!html.includes('"><script>'));
  assert.ok(html.includes('ct=script"'));
}

{
  // a hung database never blocks: the write is dropped after the timeout
  const handle = createGetHandler({
    stores,
    schedule: (task) => task(),
    supabase: () => ({ url: 'https://db.example', key: 'anon' }),
    timeoutMs: 20,
    fetch: (_url, init) =>
      new Promise((_, reject) =>
        init.signal.addEventListener('abort', () => reject(new Error('t'))),
      ),
  });
  const t0 = Date.now();
  assert.equal(handle(req('/get', UA.android)).status, 302);
  assert.ok(Date.now() - t0 < 20, 'the redirect does not wait for the counter');
}

console.log('get-link ok');
