import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it } from 'vitest';

import { proxy } from '../src/proxy';

const call = (url: string, canonical: string | null = 'app.example.org') => {
  if (canonical === null) delete process.env.CANONICAL_HOST;
  else process.env.CANONICAL_HOST = canonical;
  const u = new URL(url);
  return proxy(new NextRequest(url, { headers: { host: u.host } }));
};

afterEach(() => delete process.env.CANONICAL_HOST);

describe('legacy host redirect', () => {
  it('308s a page with path and query kept', () => {
    const res = call('https://app.wavs.co.in/g/abc?x=1&y=2');
    expect(res.status).toBe(308);
    expect(res.headers.get('location')).toBe('https://app.example.org/g/abc?x=1&y=2');
  });

  it.each([
    '/.well-known/apple-app-site-association',
    '/.well-known/assetlinks.json',
    '/apple-app-site-association',
    '/api/mcp',
    '/auth/callback',
    '/auth/two-step',
    '/oauth/consent',
    '/_next/static/x.js',
  ])('leaves %s alone', (path) => {
    expect(call(`https://app.wavs.co.in${path}?a=1`).status).toBe(200);
  });

  it('does nothing when CANONICAL_HOST is unset', () => {
    expect(call('https://app.wavs.co.in/g/abc', null).status).toBe(200);
  });

  it('does nothing on the canonical host or vercel.app', () => {
    expect(call('https://app.example.org/g/abc').status).toBe(200);
    expect(call('https://waves-web-git-x.vercel.app/g/abc').status).toBe(200);
  });
});
