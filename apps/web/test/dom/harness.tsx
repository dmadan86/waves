import { cleanup, render, type RenderResult } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { afterEach, vi } from 'vitest';

/**
 * Real DOM tests: effects run, the api client and fetch are stubbed per test.
 *
 * handlers are keyed by call path: 'groups.list' for waves.groups.list(...),
 * 'from:expenses' for supabase.from('expenses')...(awaited), 'rpc:name',
 * 'fetch' for fetch(). A handler gets the call arguments; it returns the value
 * (or throws, or rejects) for that call. Unlisted calls resolve to [] for the
 * api client and { data: [], error: null } for supabase.
 */
export const api = {
  handlers: {} as Record<string, (...args: unknown[]) => unknown>,
  calls: [] as { path: string; args: unknown[] }[],
  signedIn: true,
  /** When the signed-in account was made; unset reads as an older account. */
  createdAt: undefined as string | undefined,
  router: { push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn(), prefetch: vi.fn() },
  params: {
    groupId: 'g1',
    memberId: 'm1',
    expenseId: 'e1',
    token: 't1',
    code: 'c1',
    personKey: 'k1',
  } as Record<string, string>,
  search: new URLSearchParams(),
  reset() {
    this.handlers = {};
    this.calls = [];
    this.signedIn = true;
    this.createdAt = undefined;
    this.params = {
      groupId: 'g1',
      memberId: 'm1',
      expenseId: 'e1',
      token: 't1',
      code: 'c1',
      personKey: 'k1',
    };
    this.search = new URLSearchParams();
    Object.values(this.router).forEach((f) => f.mockClear());
  },
};

function call(path: string, args: unknown[], fallback: unknown): unknown {
  api.calls.push({ path, args });
  const h = api.handlers[path];
  return h ? h(...args) : fallback;
}

/** What an unhandled api call resolves to when it is not a list. */
const DEFAULTS: Record<string, unknown> = { membersByGroup: new Map(), allGroups: [] };

function wavesStub(path: string[] = []): unknown {
  const fn = function () {};
  return new Proxy(fn, {
    get: (_t, k) => (typeof k === 'symbol' || k === 'then' ? undefined : wavesStub([...path, k])),
    apply: (_t, _this, args) => {
      try {
        return Promise.resolve(call(path.join('.'), args, DEFAULTS[path.join('.')] ?? []));
      } catch (e) {
        return Promise.reject(e);
      }
    },
  });
}

function chain(path: string, args0: unknown[]): unknown {
  const make = (): unknown =>
    new Proxy(function () {}, {
      get: (_t, k) => {
        if (k === 'then') {
          return (res: (v: unknown) => void, rej: (e: unknown) => void) => {
            try {
              Promise.resolve(call(path, args0, { data: [], error: null, count: 0 })).then(
                res,
                rej,
              );
            } catch (e) {
              rej(e);
            }
          };
        }
        if (typeof k === 'symbol') return undefined;
        return () => make();
      },
    });
  return make();
}

const supabaseStub = {
  from: (table: string) => chain(`from:${table}`, [table]),
  rpc: (name: string, args?: unknown) => chain(`rpc:${name}`, [args]),
  auth: new Proxy(
    {},
    {
      get: (_t, k) =>
        typeof k === 'string'
          ? async (...a: unknown[]) =>
              call(`auth.${k}`, a, {
                data: { session: null, user: null, subscription: null },
                error: null,
              })
          : undefined,
    },
  ),
  storage: {
    from: () => ({
      upload: async () => ({ data: {}, error: null }),
      remove: async () => ({ data: [], error: null }),
      createSignedUrl: async () => ({ data: { signedUrl: 'http://x/y' }, error: null }),
    }),
  },
  channel: () => ({
    on() {
      return this;
    },
    subscribe() {
      return this;
    },
    unsubscribe() {},
  }),
  removeChannel() {},
};

/** For files that must register the client mock statically (vi.mock) rather than at install time. */
export const wavesMock = () => ({ waves: wavesStub(), supabase: supabaseStub });

let Providers: (p: { children: ReactNode }) => ReactElement;

/** Call once in beforeAll, before importing anything under test. */
export async function installDom(): Promise<void> {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://localhost';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon';
  vi.doMock('next/navigation', () => ({
    redirect: (to: string) => {
      throw new Error(`redirect:${to}`);
    },
    notFound: () => {
      throw new Error('notFound');
    },
    usePathname: () => '/',
    useParams: () => api.params,
    useRouter: () => api.router,
    useSearchParams: () => api.search,
  }));
  vi.doMock('next/link', () => ({
    default: ({ href, children, ...rest }: { href: unknown; children: ReactNode }) => (
      <a
        href={String(typeof href === 'object' ? (href as { pathname?: string }).pathname : href)}
        {...rest}
      >
        {children}
      </a>
    ),
  }));
  vi.doMock('@/lib/waves', () => ({ waves: wavesStub(), supabase: supabaseStub }));
  vi.doMock('@/lib/auth', () => ({
    useAuth: () => ({
      session: api.signedIn
        ? {
            user: {
              id: 'u1',
              email: 'ana@example.com',
              user_metadata: { full_name: 'Ana' },
              created_at: api.createdAt,
            },
            access_token: 'tok',
          }
        : null,
      profileId: api.signedIn ? 'p1' : null,
      isGuest: false,
      loading: false,
      signInWithGoogle: async () => {},
      signInWithGoogleCredential: async () => {},
      signInWithApple: async () => {},
      signInWithEmail: async () => {},
      verifyEmailCode: async () => {},
      withPassword: async () => ({ confirmEmail: false }),
      signOut: async () => {},
    }),
    useAccount: () => ({ userName: 'Ana', avatarUrl: null }),
    AuthProvider: ({ children }: { children: ReactNode }) => children,
  }));
  // Load the mocked client once up front: modules that import it lazily and concurrently race the mock factory.
  await import('../../src/lib/waves');
  vi.stubGlobal('fetch', async (url: unknown, init: unknown) => {
    const out = call('fetch', [url, init], { ok: true });
    if (out instanceof Response) return out;
    return new Response(JSON.stringify(out), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });
  const [{ Language }, { StringsProvider }, { SyncProvider }, { ThemeProvider }] =
    await Promise.all([
      import('../../src/i18n'),
      import('../../src/i18n-context'),
      import('../../src/lib/sync'),
      import('../../src/lib/theme'),
    ]);
  Providers = function TestProviders({ children }) {
    return (
      <StringsProvider language={Language.En} locale="en-GB">
        <ThemeProvider>
          <SyncProvider>{children}</SyncProvider>
        </ThemeProvider>
      </StringsProvider>
    );
  };
}

/** Render inside the real strings/theme/sync providers. */
export function mount(ui: ReactElement): RenderResult {
  return render(ui, { wrapper: Providers });
}

afterEach(() => {
  cleanup();
  api.reset();
});
