// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { IdentityError } from '@waves/core';

import { installDom, mount } from '../harness';

const auth = {
  session: { user: { id: 'u1' } } as unknown,
  signInWithGoogle: vi.fn(async () => {}),
  signInWithGoogleCredential: vi.fn(async () => {}),
  signInWithApple: vi.fn(async () => {}),
  signInWithEmail: vi.fn(async () => {}),
  verifyEmailCode: vi.fn(async () => {}),
  withPassword: vi.fn(async () => ({ confirmEmail: false })),
  signOut: vi.fn(async () => {}),
};

beforeAll(async () => {
  await installDom();
  vi.doMock('@/lib/auth', () => ({
    useAuth: () => ({ ...auth, profileId: 'p1', isGuest: false, loading: false }),
    useAccount: () => ({ userName: 'Ana', avatarUrl: null }),
  }));
});

beforeEach(() => {
  auth.session = { user: { id: 'u1' } };
  Object.values(auth).forEach(
    (f) => typeof f === 'function' && (f as ReturnType<typeof vi.fn>).mockReset(),
  );
  auth.withPassword.mockResolvedValue({ confirmEmail: false });
});

async function open(props: Record<string, unknown> = {}) {
  const { SignIn } = await import('../../../src/components/SignIn');
  return mount(<SignIn {...props} />);
}
const type = (placeholder: string, value: string) =>
  fireEvent.change(screen.getByPlaceholderText(placeholder), { target: { value } });
const alert = () => screen.findByRole('alert');

describe('SignIn', () => {
  it('refuses something that is not an email before calling anything', async () => {
    await open();
    type('you@email.com', 'nope');
    fireEvent.submit(screen.getByRole('button', { name: 'Sign in' }).closest('form')!);
    expect((await alert()).textContent).toBe('That does not look like an email address.');
    fireEvent.click(screen.getByText('Email me a sign-in code instead'));
    expect(auth.withPassword).not.toHaveBeenCalled();
    expect(auth.signInWithEmail).not.toHaveBeenCalled();
  });

  it('signs up, then finishes with the mailed code as a signup', async () => {
    auth.withPassword.mockResolvedValue({ confirmEmail: true });
    const back = vi.fn();
    await open({ note: 'Join Goa trip', onBack: { label: 'Back to invite', run: back } });
    expect(screen.getByTestId('join-account-why').textContent).toBe('Join Goa trip');
    fireEvent.click(screen.getByText('Back to invite'));
    expect(back).toHaveBeenCalled();
    fireEvent.click(screen.getByText('New here? Create an account'));
    fireEvent.click(screen.getByLabelText('Show password'));
    expect((screen.getByPlaceholderText('Password') as HTMLInputElement).type).toBe('text');
    type('you@email.com', ' ana@example.com ');
    type('Password', 'longpassword');
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    await screen.findByText('Check your inbox');
    expect(auth.withPassword).toHaveBeenCalledWith('ana@example.com', 'longpassword', 'sign_up');
    type('123456', '12a3');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect((await alert()).textContent).toBe('Type all 6 digits.');
    type('123456', '123456');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() =>
      expect(auth.verifyEmailCode).toHaveBeenCalledWith('ana@example.com', '123456', 'signup'),
    );
  });

  it('words a password the rules refuse, and a failed sign-in', async () => {
    auth.withPassword.mockRejectedValueOnce(new IdentityError('PASSWORD_TOO_SHORT', 'short'));
    await open();
    type('you@email.com', 'ana@example.com');
    type('Password', 'x');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect((await alert()).textContent).toMatch(/8|characters|short/i);
    auth.withPassword.mockRejectedValueOnce(new IdentityError('EMAIL_NOT_VALID', 'bad'));
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe(
        'That does not look like an email address.',
      ),
    );
    auth.withPassword.mockRejectedValueOnce(new Error('Invalid login credentials'));
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).not.toMatch(/That does not look/),
    );
  });

  it('mails a code, rejects a wrong one, and can start over', async () => {
    auth.verifyEmailCode.mockRejectedValueOnce(new Error('Token has expired or is invalid'));
    await open();
    type('you@email.com', 'ana@example.com');
    fireEvent.click(screen.getByText('Email me a sign-in code instead'));
    await screen.findByText('We sent a 6-digit code to ana@example.com. Type it here.');
    type('123456', '654321');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await alert();
    expect(auth.verifyEmailCode).toHaveBeenCalledWith('ana@example.com', '654321', 'email');
    fireEvent.click(screen.getByText('Use a different email'));
    await screen.findByText('Welcome to Waves');
  });

  it('says so when the code cannot be mailed', async () => {
    auth.signInWithEmail.mockRejectedValueOnce(new Error('smtp down'));
    await open();
    type('you@email.com', 'ana@example.com');
    fireEvent.click(screen.getByText('Email me a sign-in code instead'));
    await alert();
    expect(screen.queryByText('Check your inbox')).toBeNull();
  });

  it('starts Google and Apple, and reports when they fail', async () => {
    auth.signInWithApple.mockRejectedValueOnce(new Error('popup blocked'));
    auth.signInWithGoogle.mockRejectedValueOnce(new Error('popup blocked'));
    await open();
    fireEvent.click(screen.getByText('Continue with Apple'));
    await alert();
    fireEvent.click(screen.getByText('Continue with Google'));
    await waitFor(() => expect(auth.signInWithGoogle).toHaveBeenCalled());
    expect(auth.signInWithApple).toHaveBeenCalled();
    expect(screen.getByRole('alert')).toBeTruthy();
  });

  it('offers Google in-page to somebody signed out, falling back to the redirect', async () => {
    auth.session = null;
    vi.stubEnv('NEXT_PUBLIC_GOOGLE_CLIENT_ID', 'cid');
    let callback: (r: { credential?: string }) => void = () => {};
    (window as unknown as { google: unknown }).google = {
      accounts: {
        id: {
          initialize: (cfg: { callback: typeof callback }) => {
            callback = cfg.callback;
          },
          renderButton: (p: HTMLElement) => p.appendChild(document.createElement('div')),
          prompt: () => {},
          cancel: () => {},
        },
      },
    };
    const { GOOGLE_CREDENTIAL_NEEDS_REDIRECT } = await import('@waves/api-client');
    auth.signInWithGoogleCredential
      .mockRejectedValueOnce(new Error(GOOGLE_CREDENTIAL_NEEDS_REDIRECT))
      .mockRejectedValueOnce(new Error('bad token'));
    await open();
    await waitFor(() => expect(screen.queryByText('Continue with Google')).toBeNull());
    callback({ credential: 'jwt' });
    await waitFor(() => expect(auth.signInWithGoogle).toHaveBeenCalled());
    callback({ credential: 'jwt2' });
    await alert();
    expect(auth.signInWithGoogleCredential).toHaveBeenCalledTimes(2);
    delete (window as unknown as { google?: unknown }).google;
    vi.unstubAllEnvs();
  });
});
