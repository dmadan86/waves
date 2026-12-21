import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getUser = vi.fn();
const check = vi.fn();
const serve = vi.fn(async () => new Response('served', { status: 200 }));
const build = vi.fn(() => ({ server: true }));
const createClient = vi.fn(() => ({ auth: { getUser } }));

function jwt(payload: Record<string, unknown>): string {
  const b = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b({ alg: 'none' })}.${b(payload)}.sig`;
}

async function load(env: Record<string, string | undefined>) {
  vi.resetModules();
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  vi.doMock('@supabase/supabase-js', () => ({ createClient }));
  vi.doMock('@waves/agent-mcp/http', () => ({ serveMcpOverHttp: serve }));
  vi.doMock('@waves/agent-mcp/tools', () => ({ buildWavesServer: build }));
  vi.doMock('@waves/agent-mcp/session', () => ({
    checkAgentSession: check,
    refusalResponse: () => new Response('refused', { status: 429 }),
  }));
  return import('../../../src/app/api/mcp/route');
}

const req = (auth?: string) =>
  new Request('https://waves.test/api/mcp', {
    method: 'POST',
    headers: auth ? { authorization: auth } : {},
  });

beforeEach(() => {
  vi.clearAllMocks();
  check.mockResolvedValue({ ok: true, readOnly: false });
});
afterEach(() => {
  delete process.env.WAVES_MCP_READONLY;
});

describe('/api/mcp', () => {
  it('500s when no project is configured', async () => {
    const { POST } = await load({
      NEXT_PUBLIC_SUPABASE_URL: undefined,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: undefined,
    });
    expect((await POST(req('Bearer x'))).status).toBe(500);
  });

  const env = { NEXT_PUBLIC_SUPABASE_URL: 'http://sb', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon' };

  it('challenges a request with no token', async () => {
    const { POST } = await load(env);
    const res = await POST(req());
    expect(res.status).toBe(401);
    expect(res.headers.get('WWW-Authenticate')).toMatch(/resource_metadata/i);
    expect(createClient).not.toHaveBeenCalled();
  });

  it('refuses a token Supabase cannot resolve, or one with no client id', async () => {
    const { POST } = await load(env);
    getUser.mockResolvedValueOnce({ data: { user: null }, error: new Error('bad') });
    const a = await POST(req('Bearer abc'));
    expect(a.status).toBe(401);
    expect(a.headers.get('WWW-Authenticate')).toContain('invalid_token');
    getUser.mockResolvedValueOnce({ data: { user: { id: 'u1' } }, error: null });
    expect((await POST(req(`Bearer ${jwt({ sub: 'u1' })}`))).status).toBe(401);
  });

  it('passes a refusal from the session check through', async () => {
    const { POST } = await load(env);
    getUser.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });
    check.mockResolvedValueOnce({ ok: false });
    expect((await POST(req(`Bearer ${jwt({ client_id: 'c1' })}`))).status).toBe(429);
  });

  it('serves with the caller token, read-only when the env says so', async () => {
    const { POST, GET } = await load(env);
    const token = jwt({ client_id: 'c1' });
    getUser.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });
    expect(await (await POST(req(`Bearer ${token}`))).text()).toBe('served');
    expect(build).toHaveBeenLastCalledWith(expect.anything(), 'u1', false);
    expect(JSON.stringify(createClient.mock.calls[0])).toContain(`Bearer ${token}`);
    process.env.WAVES_MCP_READONLY = 'TRUE';
    await POST(req(`Bearer ${token}`));
    expect(build).toHaveBeenLastCalledWith(expect.anything(), 'u1', true);
    const g = GET();
    expect(g.status).toBe(405);
    expect(g.headers.get('Allow')).toBe('POST');
  });
});
