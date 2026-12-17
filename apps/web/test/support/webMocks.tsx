import { vi } from 'vitest';

/** A client whose every call resolves to "no rows, no error": the empty-account state. */
export function deepStub(): unknown {
  const fn = function () {} as unknown as Record<string | symbol, unknown>;
  const proxy: unknown = new Proxy(fn, {
    get: (_t, k) => {
      if (k === 'then') return (res: (v: unknown) => void) => res({ data: [], error: null, count: 0 });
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

export function installWebMocks(): void {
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
    useParams: () => ({ groupId: 'g1', memberId: 'm1', expenseId: 'e1', token: 't1', code: 'c1', personKey: 'k1' }),
    useRouter: () => ({ push() {}, replace() {}, refresh() {}, back() {}, prefetch() {} }),
    useSearchParams: () => new URLSearchParams(),
  }));
  vi.doMock('next/headers', () => ({
    headers: async () => new Headers({ 'accept-language': 'en' }),
    cookies: async () => ({ get: () => undefined, getAll: () => [] }),
  }));
  vi.doMock('@/lib/waves', () => ({ waves: deepStub(), supabase: deepStub() }));
  vi.doMock('@/lib/auth', () => ({
    useAuth: () => auth.value(),
    useAccount: () => ({ userName: 'Ana', avatarUrl: null }),
    AuthProvider: ({ children }: { children: unknown }) => children,
  }));
}
