// Self-check (the website has no test runner):
//   node --experimental-strip-types website/tests/legacy-redirect.test.mjs
import assert from 'node:assert/strict';

import { legacyRedirectUrl } from '../src/lib/legacy-redirect.ts';

const to = (host, path, search = '', canonical = 'example.org') =>
  legacyRedirectUrl(host, path, search, canonical);

assert.equal(to('wavs.co.in', '/en/pricing', '?a=1&b=2'), 'https://example.org/en/pricing?a=1&b=2');
assert.equal(to('www.wavs.co.in', '/'), 'https://example.org/');
assert.equal(to('WAVS.co.in:443', '/get'), 'https://example.org/get');

for (const p of [
  '/.well-known/apple-app-site-association',
  '/.well-known/assetlinks.json',
  '/apple-app-site-association',
  '/api/download',
  '/auth/callback',
  '/_next/static/x.js',
]) {
  assert.equal(to('wavs.co.in', p, '?a=1'), null, p);
}

assert.equal(legacyRedirectUrl('wavs.co.in', '/en', '', undefined), null, 'unset');
assert.equal(to('example.org', '/en'), null, 'canonical host');
assert.equal(to('waves-git-x.vercel.app', '/en'), null, 'vercel.app');
console.log('legacy-redirect ok');
