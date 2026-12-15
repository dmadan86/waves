// Self-check: node --experimental-strip-types website/tests/fill.test.mjs
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

import { fillTokens, publicTokens } from '../src/i18n/fill.ts';

const dir = new URL('../src/i18n/dictionaries/', import.meta.url);
const en = JSON.parse(readFileSync(new URL('en.json', dir), 'utf8'));
const text = (d) => JSON.stringify(d);

// no env: the rendered copy uses the production openwaves.ai addresses
const defaults = text(fillTokens(en, publicTokens({})));
assert.ok(defaults.includes('Open app.openwaves.ai in any browser'));
assert.match(defaults, /add waves --url https:\/\/app\.openwaves\.ai\/api\/mcp"/);
assert.ok(defaults.includes('hello@openwaves.ai'));
assert.ok(!/\{(appHost|appUrl|siteHost|supportEmail)\}/.test(defaults));

// configured: the same copy follows the env
const configured = text(
  fillTokens(
    en,
    publicTokens({
      NEXT_PUBLIC_SITE_URL: 'https://example.org',
      NEXT_PUBLIC_APP_URL: 'https://app.example.org',
      NEXT_PUBLIC_SUPPORT_EMAIL: 'hi@example.org',
    }),
  ),
);
assert.ok(configured.includes('Open app.example.org in any browser'));
assert.match(configured, /add waves --url https:\/\/app\.example\.org\/api\/mcp"/);
assert.ok(configured.includes('hi@example.org'));
assert.ok(!configured.includes('wavs.co.in'));

// no dictionary hard-codes the app host any more
for (const file of readdirSync(dir)) {
  assert.ok(!readFileSync(new URL(file, dir), 'utf8').includes('app.wavs.co.in'), file);
}
console.log('fill ok');
