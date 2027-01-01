/**
 * Where a browser sign-in may return to. Auth compares these exactly and sends anything else to `site_url`, so a missing
 * line ends every Google and Apple sign-in in the wrong app. The hosted project has its own list (docs/dev/sign-in.md).
 */

import { readFileSync } from 'node:fs';

import { expect, it } from 'vitest';

const config = readFileSync(new URL('../../config.toml', import.meta.url), 'utf8');
const urls = [
  .../^additional_redirect_urls = \[([^\]]*)\]/m.exec(config)![1]!.matchAll(/"([^"]+)"/g),
].map((match) => match[1]!);

it.each([
  ['Waves on a phone', 'waves://auth'],
  ['Waves on the web', 'https://app.wavs.co.in/auth/callback'],
  ['Waves Business on a phone', 'wavesbusiness://auth'],
  ['Waves Business on the web', 'https://business.openwaves.ai/auth/callback'],
])('%s can finish a browser sign-in', (_app, url) => {
  expect(urls).toContain(url);
});

it('allows no pattern, which could send a session to an address that is not ours', () => {
  expect(urls.filter((url) => url.includes('*'))).toEqual([]);
});

it('falls back to personal Waves', () => {
  expect(config).toMatch(/^site_url = "https:\/\/app\.wavs\.co\.in"$/m);
});
