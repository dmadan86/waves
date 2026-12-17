import { vi } from 'vitest';

/** Everything the data layer touches that needs a server: session, headers, Supabase. */
export const rpcCalls: { fn: string; args: unknown }[] = [];
export const fixtures: {
  rows: Record<string, unknown>;
  error?: { code: string; message: string };
} = {
  rows: {},
};

function chain(table: string): unknown {
  const result = () => ({
    data: fixtures.rows[table] ?? [],
    error: fixtures.error ? { ...fixtures.error, code: 'PGRST205' } : null,
  });
  const proxy: unknown = new Proxy(function () {}, {
    get: (_t, k) => {
      if (k === 'then') return (res: (v: unknown) => void) => res(result());
      return () => proxy;
    },
  });
  return proxy;
}

export function installMocks(): void {
  // No test may reach a real store or Google API, nor inherit the developer's credentials.
  for (const k of [
    'ASC_KEY_ID',
    'ASC_ISSUER_ID',
    'ASC_PRIVATE_KEY',
    'ASC_APP_ID',
    'PLAY_REPORTS_SA_JSON',
    'GSC_SITE_URL',
    'PSI_API_KEY',
  ])
    delete process.env[k];
  vi.stubGlobal('fetch', async (url: unknown) => {
    throw new Error(`unexpected network call in a test: ${String(url)}`);
  });
  process.env.SUPABASE_URL = 'http://localhost';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
  process.env.ADMIN_SESSION_SECRET = 'a-test-secret-that-is-long-enough-for-hmac-0123456789';
  vi.doMock('server-only', () => ({}));
  vi.doMock('next/headers', () => ({
    cookies: async () => ({ get: () => ({ value: 'ok' }) }),
    headers: async () => new Headers({ 'x-forwarded-for': '1.2.3.4' }),
  }));
  vi.doMock('next/navigation', () => ({
    redirect: (to: string) => {
      throw new Error(`redirect:${to}`);
    },
    notFound: () => {
      throw new Error('notFound');
    },
    usePathname: () => '/',
    useRouter: () => ({ push() {}, replace() {}, refresh() {} }),
    useSearchParams: () => new URLSearchParams(),
  }));
  vi.doMock('next/server', async (orig) => ({ ...(await orig<object>()), after: () => {} }));
  vi.doMock('next/cache', () => ({ revalidatePath() {}, revalidateTag() {} }));
  vi.doMock('@/lib/session', async (orig) => ({
    ...(await orig<object>()),
    isValidToken: async () => true,
  }));
  vi.doMock('@supabase/supabase-js', () => ({
    createClient: () => ({
      rpc: async (fn: string, args: unknown) => {
        rpcCalls.push({ fn, args });
        return { data: fixtures.rows[fn] ?? [], error: fixtures.error ?? null };
      },
      from: (t: string) => chain(t),
    }),
  }));
}
