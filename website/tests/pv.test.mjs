// Self-check (the website has no test runner):
//   node --experimental-strip-types website/tests/pv.test.mjs
import assert from 'node:assert/strict';

import { buildRow, makeLimiter, optedOut } from '../src/lib/pv.ts';

const CHROME =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126 Mobile Safari/537.36';
const req = { userAgent: CHROME, country: 'in' };

// bots and missing UA are dropped
for (const ua of [null, '', 'Googlebot/2.1', 'curl/8.0', 'Lighthouse', 'facebookexternalhit/1.1']) {
  assert.equal(buildRow({ path: '/en' }, { userAgent: ua, country: 'IN' }), null, String(ua));
}

// utm parse, referrer host only, query dropped, own host nulled
const row = buildRow(
  {
    path: '/en/privacy?token=secret#x',
    referrer: 'https://www.Reddit.com/r/x?q=1',
    utm: {
      utm_source: 'reddit',
      utm_campaign: 'c'.repeat(300),
      utm_term: 'ignored',
      utm_medium: 7,
    },
    event: 'get_app_click',
  },
  req,
);
assert.equal(row.path, '/en/privacy');
assert.equal(row.referrer_host, 'reddit.com');
assert.equal(row.utm_source, 'reddit');
assert.equal(row.utm_campaign.length, 100);
assert.equal(row.utm_medium, null);
assert.equal(row.country, 'IN');
assert.equal(row.device, 'mobile');
assert.equal(row.locale, 'en');
assert.equal(buildRow({ path: '/en', referrer: 'https://wavs.co.in/ta' }, req).referrer_host, null);

// no PII: only the known columns, no UA or IP anywhere
assert.deepEqual(Object.keys(row).sort(), [
  'country',
  'device',
  'event',
  'locale',
  'path',
  'referrer_host',
  'utm_campaign',
  'utm_medium',
  'utm_source',
]);
assert.ok(!JSON.stringify(row).includes('Pixel'));

// bad input
assert.equal(buildRow({ path: 'en' }, req), null);
assert.equal(buildRow({ path: '/en', event: 'purchase' }, req), null);
assert.equal(buildRow('x', req), null);
assert.equal(buildRow({ path: '/en' }, { ...req, country: 'India' }).country, null);
assert.equal(
  buildRow({ path: '/en' }, { userAgent: 'Mozilla/5.0 (iPad; CPU OS 17)', country: null }).device,
  'tablet',
);

// DNT / GPC
assert.ok(optedOut(new Headers({ dnt: '1' })));
assert.ok(optedOut(new Headers({ 'sec-gpc': '1' })));
assert.ok(!optedOut(new Headers()));

// rate limit
const allow = makeLimiter(2, 1000);
assert.deepEqual(
  [allow('a', 0), allow('a', 1), allow('a', 2), allow('b', 2), allow('a', 1001)],
  [true, true, false, true, true],
);
console.log('pv ok');
