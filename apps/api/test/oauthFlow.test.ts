/**
 * The OAuth endpoints and the developer console, over the in-memory backend:
 * what is checked before the database is asked, what is sent to it, and what a
 * client is told.
 */

import { createHash } from 'node:crypto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { PEOPLE, testUuid } from '@waves/core/testing';

import { CredentialKind, mintCredential, verifyCredential } from '../src/server/credentials';
import { developerApi, ME, resetDeployment, SESSION, TOKEN_SECRET } from './support';

const VERIFIER = 'v'.repeat(43);
const CHALLENGE = createHash('sha256').update(VERIFIER).digest('base64url');
const REDIRECT = 'https://app.example.com/callback?keep=1';
const APP = testUuid(0xa99, 1);
/** One character of the signature changed, always to a different one. */
const tampered = (token: string) =>
  token.slice(0, -10) + (token.at(-10) === 'x' ? 'y' : 'x') + token.slice(-9);
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

let api: ReturnType<typeof developerApi>;
beforeEach(() => {
  api = developerApi();
});
afterEach(resetDeployment);

async function form(path: string, fields: Record<string, string>, headers = {}) {
  const response = await api.app.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers },
    body: new URLSearchParams(fields).toString(),
  });
  const text = await response.text();
  return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : {} };
}

const authorizeParams = {
  response_type: 'code',
  client_id: 'wvc_example',
  redirect_uri: REDIRECT,
  scope: 'groups.read expenses.read',
  code_challenge: CHALLENGE,
  code_challenge_method: 'S256',
  state: 'xyz',
};

describe('asking for consent', () => {
  it('sends the browser to our own consent page, never to the redirect it was given', async () => {
    const response = await api.app.request(
      `/oauth/authorize?${new URLSearchParams({ ...authorizeParams, redirect_uri: 'https://evil.example.net' })}`,
    );
    expect(response.status).toBe(302);
    const to = new URL(response.headers.get('location')!);
    expect(to.origin + to.pathname).toBe('https://web.example.test/developers/authorize');
    expect(to.searchParams.get('state')).toBe('xyz');
    expect(api.backend.calls).toHaveLength(0);
  });

  it.each([
    ['a plain challenge', { code_challenge_method: 'plain' }, 'invalid_request'],
    ['a short challenge', { code_challenge: 'abc' }, 'invalid_request'],
    ['the implicit flow', { response_type: 'token' }, 'invalid_request'],
    ['an unknown scope', { scope: 'groups.read everything' }, 'invalid_scope'],
    ['no client', { client_id: '' }, 'invalid_request'],
  ])('refuses %s without redirecting', async (_what, wrong, error) => {
    const response = await api.app.request(
      `/oauth/authorize?${new URLSearchParams({ ...authorizeParams, ...wrong })}`,
    );
    expect(response.status).toBe(400);
    expect(response.headers.get('location')).toBeNull();
    expect(await response.json()).toMatchObject({ error });
  });

  it('issues a code only to a signed-in person, for themselves, storing its hash', async () => {
    api.backend.rpcs.waves_api_issue_code = () => ({ data: null });
    const signedOut = await api.call('POST', '/oauth/authorize', authorizeParams, {
      authorization: 'Bearer somebody-else',
    });
    expect(signedOut.status).toBe(401);
    expect(api.backend.callsTo('waves_api_issue_code')).toHaveLength(0);

    const { status, body } = await api.call('POST', '/oauth/authorize', authorizeParams);
    expect(status).toBe(200);
    const target = new URL(body.redirect_to);
    expect(target.searchParams.get('keep')).toBe('1');
    expect(target.searchParams.get('state')).toBe('xyz');
    const code = target.searchParams.get('code')!;
    expect(verifyCredential(TOKEN_SECRET, code)).toMatchObject({
      kind: CredentialKind.Code,
      profileId: ME.id,
    });
    const [call] = api.backend.callsTo('waves_api_issue_code');
    expect(call!.authorization).toBe(`Bearer ${SESSION}`);
    expect(call!.body).toMatchObject({ p_code_hash: sha256(code), p_redirect_uri: REDIRECT });
    expect(JSON.stringify(call!.body)).not.toContain(code);
  });
});

describe('exchanging a code', () => {
  const code = mintCredential(TOKEN_SECRET, CredentialKind.Code, PEOPLE.kavin.id);
  const exchange = {
    grant_type: 'authorization_code',
    client_id: 'wvc_example',
    client_secret: 'shh',
    code: code.token,
    redirect_uri: REDIRECT,
    code_verifier: VERIFIER,
  };

  it('returns tokens for the person who approved, and stores only hashes', async () => {
    api.backend.rpcs.waves_api_consume_code = () => ({
      data: { refreshTokenId: testUuid(1, 1), scopes: ['groups.read', 'offline_access'] },
    });
    const { status, headers, body } = await form('/oauth/token', exchange);
    expect(status).toBe(200);
    expect(headers.get('cache-control')).toBe('no-store');
    expect(body).toMatchObject({ token_type: 'Bearer', scope: 'groups.read offline_access' });
    expect(verifyCredential(TOKEN_SECRET, body.access_token)).toMatchObject({
      kind: CredentialKind.Access,
      profileId: PEOPLE.kavin.id,
    });
    const sent = api.backend.callsTo('waves_api_consume_code')[0]!.body;
    expect(sent).toMatchObject({
      p_code_hash: sha256(code.token),
      p_access_hash: sha256(body.access_token),
      p_refresh_hash: sha256(body.refresh_token),
      p_client_secret_hash: sha256('shh'),
      p_code_verifier: VERIFIER,
      p_redirect_uri: REDIRECT,
    });
    expect(JSON.stringify(sent)).not.toContain(body.access_token);
  });

  it('does not hand out a refresh token the database did not write', async () => {
    api.backend.rpcs.waves_api_consume_code = () => ({
      data: { refreshTokenId: null, scopes: ['groups.read'] },
    });
    expect((await form('/oauth/token', exchange)).body).not.toHaveProperty('refresh_token');
  });

  it('takes the client from Basic auth, decoded', async () => {
    api.backend.rpcs.waves_api_consume_code = () => ({
      data: { refreshTokenId: null, scopes: ['groups.read'] },
    });
    const basic = Buffer.from('wvc%3Aid:s%25cret').toString('base64');
    await form('/oauth/token', exchange, { authorization: `Basic ${basic}` });
    expect(api.backend.callsTo('waves_api_consume_code')[0]!.body).toMatchObject({
      p_client_id: 'wvc:id',
      p_client_secret_hash: sha256('s%cret'),
    });
  });

  it.each([
    ['a tampered code', { code: tampered(code.token) }, 400, 'invalid_grant'],
    ['a short verifier', { code_verifier: 'v'.repeat(42) }, 400, 'invalid_request'],
    ['no redirect', { redirect_uri: '' }, 400, 'invalid_request'],
    ['no client', { client_id: '' }, 401, 'invalid_client'],
    ['a password grant', { grant_type: 'password' }, 400, 'unsupported_grant_type'],
  ])('refuses %s before the database', async (_what, wrong, status, error) => {
    const response = await form('/oauth/token', { ...exchange, ...wrong });
    expect(response.status).toBe(status);
    expect(response.body.error).toBe(error);
    expect(api.backend.calls).toHaveLength(0);
  });

  it('will not take an access token in place of a code', async () => {
    const access = mintCredential(TOKEN_SECRET, CredentialKind.Access, ME.id);
    const { body } = await form('/oauth/token', { ...exchange, code: access.token });
    expect(body.error).toBe('invalid_grant');
  });
});

describe('refreshing and revoking', () => {
  const refresh = mintCredential(TOKEN_SECRET, CredentialKind.Refresh, ME.id);
  const fields = {
    grant_type: 'refresh_token',
    client_id: 'wvc_example',
    refresh_token: refresh.token,
  };

  it('rotates: the old token is named, a new pair comes back', async () => {
    api.backend.rpcs.waves_api_rotate_refresh = () => ({
      data: { ok: true, scopes: ['groups.read', 'offline_access'] },
    });
    const { status, body } = await form('/oauth/token', fields);
    expect(status).toBe(200);
    expect(body.refresh_token).not.toBe(refresh.token);
    expect(api.backend.callsTo('waves_api_rotate_refresh')[0]!.body).toMatchObject({
      p_refresh_token_id: refresh.id,
      p_refresh_hash: sha256(refresh.token),
      p_new_refresh_hash: sha256(body.refresh_token),
      p_client_secret_hash: null,
    });
  });

  it('gives nothing for a refresh token that was already used', async () => {
    api.backend.rpcs.waves_api_rotate_refresh = () => ({
      data: { ok: false, disconnected: true, message: 'That refresh token was used twice.' },
    });
    const { status, body } = await form('/oauth/token', fields);
    expect(status).toBe(400);
    expect(body).toEqual({
      error: 'invalid_grant',
      error_description: 'That refresh token was used twice.',
    });
  });

  it('answers a revoke the same way for a live, dead or invented token', async () => {
    api.backend.rpcs.waves_api_revoke_token = () => ({ data: false });
    expect((await form('/oauth/revoke', { token: refresh.token })).status).toBe(200);
    expect((await form('/oauth/revoke', { token: 'made-up' })).status).toBe(200);
    const calls = api.backend.callsTo('waves_api_revoke_token');
    expect(calls.map((c) => c.body)).toEqual([{ p_token_id: refresh.id }]);
  });
});

describe('the developer console', () => {
  it('needs a session, and an API token is not one', async () => {
    const withToken = { authorization: `Bearer ${api.credential.token}` };
    expect((await api.call('GET', '/developer/tokens', undefined, withToken)).status).toBe(401);
    const none = await api.app.request('/developer/tokens');
    expect(none.status).toBe(401);
    expect(api.backend.callsTo('api_tokens')).toHaveLength(0);
  });

  it('shows a new token once and stores its hash', async () => {
    api.backend.rpcs.waves_api_create_token = () => ({ data: { expiresAt: '2027-01-01' } });
    const { status, body, headers } = await api.call('POST', '/developer/tokens', {
      name: ' Budget script ',
      scopes: ['expenses.read'],
      expires_in_days: 30,
    });
    expect(status).toBe(201);
    expect(headers.get('cache-control')).toBe('no-store');
    expect(verifyCredential(TOKEN_SECRET, body.token)?.profileId).toBe(ME.id);
    const sent = api.backend.callsTo('waves_api_create_token')[0]!.body;
    expect(sent).toMatchObject({
      p_name: 'Budget script',
      p_token_hash: sha256(body.token),
      p_days: 30,
    });
    expect(JSON.stringify(sent)).not.toContain(body.token);
  });

  it.each([
    [{ name: '', scopes: ['expenses.read'] }],
    [{ name: 'x', scopes: [] }],
    [{ name: 'x', scopes: ['expenses.read', 'expenses.read'] }],
    [{ name: 'x', scopes: ['admin'] }],
    [{ name: 'x', scopes: ['expenses.read'], expires_in_days: 0 }],
  ])('will not mint %j', async (body) => {
    expect((await api.call('POST', '/developer/tokens', body)).status).toBe(400);
    expect(api.backend.callsTo('waves_api_create_token')).toHaveLength(0);
  });

  it('lists only my personal tokens, and only live ones when asked', async () => {
    const token = (n: number, over = {}) => ({
      id: testUuid(0x70, n),
      profile_id: ME.id,
      kind: 'personal',
      revoked_at: null,
      expires_at: null,
      created_at: `2026-12-0${n}`,
      ...over,
    });
    api.backend.tables.api_tokens = [
      token(1),
      token(2, { revoked_at: '2026-12-03' }),
      token(3, { expires_at: '2020-01-01T00:00:00.000Z' }),
      token(4, { kind: 'access' }),
      token(5, { profile_id: PEOPLE.omar.id }),
    ];
    const ids = async (path: string) =>
      (await api.call('GET', path)).body.data.map((t: { id: string }) => t.id);
    expect(await ids('/developer/tokens')).toEqual([3, 2, 1].map((n) => testUuid(0x70, n)));
    expect(await ids('/developer/tokens?state=live')).toEqual([testUuid(0x70, 1)]);
  });

  it('says 404 when there was no live token to revoke', async () => {
    api.backend.rpcs.waves_api_revoke_token = () => ({ data: false });
    expect((await api.call('DELETE', `/developer/tokens/${APP}`)).status).toBe(404);
    api.backend.rpcs.waves_api_revoke_token = () => ({ data: true });
    expect((await api.call('DELETE', `/developer/tokens/${APP}`)).status).toBe(204);
  });
});

describe('applications', () => {
  const app = (hash: string | null) => ({
    id: APP,
    owner_profile_id: ME.id,
    name: 'Ledger export',
    client_secret_hash: hash,
    created_at: '2026-12-01',
  });
  beforeEach(() => {
    api.backend.rpcs.waves_api_update_app = () => ({ data: null });
    api.backend.rpcs.waves_api_register_app = () => ({ data: null });
  });

  it('never sends the secret hash out, only whether there is one', async () => {
    api.backend.tables.api_apps = [app('stored-hash')];
    const { text, body } = await api.call('GET', '/developer/apps');
    expect(text).not.toContain('stored-hash');
    expect(body.data[0]).toMatchObject({ confidential: true });
    expect(body.data[0]).not.toHaveProperty('client_secret_hash');
  });

  it('gives a server a secret and a phone app none', async () => {
    const wanted = {
      name: 'x',
      scopes: ['groups.read'],
      redirect_uris: [' https://a.example.com '],
    };
    const server = await api.call('POST', '/developer/apps', wanted);
    const phone = await api.call('POST', '/developer/apps', { ...wanted, confidential: false });
    expect(server.status).toBe(201);
    expect(phone.body).not.toHaveProperty('client_secret');
    const [first, second] = api.backend.callsTo('waves_api_register_app').map((c) => c.body);
    expect(first).toMatchObject({
      p_client_secret_hash: sha256(server.body.client_secret),
      p_redirect_uris: ['https://a.example.com'],
    });
    expect(second).toMatchObject({ p_client_secret_hash: null });
  });

  it('will not turn a public app confidential by accident', async () => {
    api.backend.tables.api_apps = [app(null)];
    const refused = await api.call('POST', `/developer/apps/${APP}/secret`);
    expect(refused.status).toBe(422);
    expect(api.backend.callsTo('waves_api_update_app')).toHaveLength(0);

    const meant = await api.call('POST', `/developer/apps/${APP}/secret?convert=true`);
    expect(meant.status).toBe(200);
    expect(api.backend.callsTo('waves_api_update_app')[0]!.body).toMatchObject({
      p_client_secret_hash: sha256(meant.body.client_secret),
    });
  });

  it('edits without touching the secret; null clears a field, absence leaves it', async () => {
    api.backend.tables.api_apps = [app('stored-hash')];
    const path = `/developer/apps/${APP}`;
    expect((await api.call('PATCH', path, { website_url: null })).status).toBe(200);
    expect(api.backend.callsTo('waves_api_update_app')[0]!.body).toMatchObject({
      p_website_url: '',
      p_description: null,
      p_client_secret_hash: null,
      p_redirect_uris: null,
    });
  });
});
