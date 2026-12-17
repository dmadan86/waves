import { vi } from 'vitest';

/** A client whose every call resolves to "no rows, no error": the empty-account state. */
export function deepStub(resolved: unknown = { data: [], error: null, count: 0 }): unknown {
  const fn = function () {} as unknown as Record<string | symbol, unknown>;
  const proxy: unknown = new Proxy(fn, {
    get: (_t, k) => {
      if (k === 'then') return (res: (v: unknown) => void) => res(resolved);
      if (k === Symbol.toPrimitive) return () => '';
      if (k === Symbol.iterator) return undefined;
      return proxy;
    },
    apply: () => proxy,
  });
  return proxy;
}

export const auth = {
  signedIn: true,
  value() {
    return {
      session: this.signedIn
        ? { user: { id: 'u1', email: 'ana@example.com', user_metadata: { full_name: 'Ana' } } }
        : null,
      profileId: this.signedIn ? 'p1' : null,
      isGuest: false,
      loading: false,
      signInWithGoogle: async () => {},
      signInWithGoogleCredential: async () => {},
      signInWithApple: async () => {},
      signInWithEmail: async () => {},
      verifyEmailCode: async () => {},
      withPassword: async () => ({ confirmEmail: false }),
      signOut: async () => {},
    };
  },
};

/**
 * Server rendering never runs effects, so every page would stop at its loading state.
 * Run each effect once, synchronously, so the code up to its first await executes and
 * any state it sets without waiting shows up in the markup.
 */
export const fx = { on: true };

function inlineEffects() {
  vi.doMock('react', async (importOriginal) => {
    const actual = await importOriginal<typeof import('react')>();
    const once = (effect: () => unknown) => {
      const ran = actual.useRef(false);
      if (ran.current || !fx.on) return;
      ran.current = true;
      try {
        effect();
      } catch {
        // an effect that needs a browser API simply does not run here
      }
    };
    return {
      ...actual,
      default: { ...actual, useEffect: once, useLayoutEffect: once },
      useEffect: once,
      useLayoutEffect: once,
    };
  });
}

export function installWebMocks(): void {
  inlineEffects();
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
    useParams: () => ({
      groupId: 'g1',
      memberId: 'm1',
      expenseId: 'e1',
      token: 't1',
      code: 'c1',
      personKey: 'k1',
    }),
    useRouter: () => ({ push() {}, replace() {}, refresh() {}, back() {}, prefetch() {} }),
    useSearchParams: () => new URLSearchParams(),
  }));
  vi.doMock('next/headers', () => ({
    headers: async () => new Headers({ 'accept-language': 'en' }),
    cookies: async () => ({ get: () => undefined, getAll: () => [] }),
  }));
  vi.doMock('@/lib/waves', () => ({
    // the api client resolves to rows; the raw Supabase client to { data, error }
    waves: deepStub([]),
    supabase: deepStub(),
  }));
  vi.doMock('@/lib/auth', () => ({
    useAuth: () => auth.value(),
    useAccount: () => ({ userName: 'Ana', avatarUrl: null }),
    AuthProvider: ({ children }: { children: unknown }) => children,
  }));
}
