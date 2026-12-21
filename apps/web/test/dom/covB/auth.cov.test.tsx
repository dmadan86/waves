// @vitest-environment happy-dom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

type Listener = (s: unknown) => void;
const state = {
  session: null as unknown,
  listener: null as Listener | null,
  unsubscribed: 0,
  calls: [] as { name: string; args: unknown[] }[],
};
const rec =
  (name: string, out: unknown = undefined) =>
  async (...args: unknown[]) => {
    state.calls.push({ name, args });
    return out;
  };

beforeAll(() => {
  vi.doMock('@/lib/waves', () => ({
    waves: {
      session: async () => state.session,
      onAuthChange: (fn: Listener) => {
        state.listener = fn;
        return () => {
          state.unsubscribed += 1;
        };
      },
      signInWithGoogle: rec('google'),
      signInWithGoogleCredential: rec('googleCredential'),
      signInWithApple: rec('apple'),
      signInWithEmail: rec('email'),
      verifyEmailCode: rec('verify'),
      withPassword: rec('password', { confirmEmail: true }),
      signOut: rec('signOut'),
    },
  }));
});

afterEach(() => {
  cleanup();
  state.session = null;
  state.listener = null;
  state.calls = [];
});

async function load() {
  return import('../../../src/lib/auth');
}

describe('AuthProvider', () => {
  it('refuses useAuth outside the provider', async () => {
    const { useAuth } = await load();
    function Bare() {
      useAuth();
      return null;
    }
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Bare />)).toThrow(/inside AuthProvider/);
  });

  it('reads the session, names the account and routes every sign-in to the client', async () => {
    const { AuthProvider, useAuth, useAccount } = await load();
    state.session = {
      user: {
        id: 'u1',
        email: 'ana@example.com',
        is_anonymous: false,
        user_metadata: { name: 'Ana N', picture: 'http://img/p.png' },
      },
    };
    let auth: ReturnType<typeof useAuth> | null = null;
    function Probe() {
      auth = useAuth();
      const { userName, avatarUrl } = useAccount('Guest');
      return (
        <p>
          {auth.loading ? 'loading' : 'ready'}|{userName}|{avatarUrl}|{String(auth.isGuest)}|
          {auth.profileId}
        </p>
      );
    }
    const { unmount } = render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    await screen.findByText(/ready\|Ana N\|http:\/\/img\/p.png\|false\|u1/);
    await act(async () => {
      await auth!.signInWithGoogle();
      await auth!.signInWithGoogleCredential('id', 'nonce');
      await auth!.signInWithApple();
      await auth!.signInWithEmail('a@b.c');
      await auth!.verifyEmailCode('a@b.c', '123456');
      expect(await auth!.withPassword('a@b.c', 'pw', 'sign_up')).toEqual({ confirmEmail: true });
      await auth!.signOut();
    });
    const names = state.calls.map((c) => c.name);
    expect(names).toEqual([
      'google',
      'googleCredential',
      'apple',
      'email',
      'verify',
      'password',
      'signOut',
    ]);
    expect(String(state.calls[0]!.args[0])).toMatch(/\/auth\/callback$/);
    expect(state.calls[4]!.args).toEqual(['a@b.c', '123456', 'email']);
    expect(window.localStorage.getItem('waves.oauthProvider')).toContain('apple');
    unmount();
    expect(state.unsubscribed).toBeGreaterThan(0);
  });

  it('lets the subscription win and labels a guest', async () => {
    const { AuthProvider, useAccount } = await load();
    function Probe() {
      const { userName, avatarUrl } = useAccount('Guest');
      return (
        <p>
          {userName}/{String(avatarUrl)}
        </p>
      );
    }
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    await waitFor(() => expect(state.listener).not.toBeNull());
    act(() => state.listener!({ user: { id: 'g', is_anonymous: true, user_metadata: {} } }));
    await screen.findByText('Guest/null');
    act(() => state.listener!(null));
    await screen.findByText('You/null');
  });
});
