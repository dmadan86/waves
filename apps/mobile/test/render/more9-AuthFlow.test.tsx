import { describe, expect, it, vi } from 'vitest';
import { AuthFlow } from '@/components/AuthFlow';
import { text } from './render';
const authState = vi.hoisted(() => ({ guest: false, guestAllowed: true }));
vi.mock('@/lib/auth', () => ({
  useAuth: () => ({
    withPassword: vi.fn(),
    withGoogle: vi.fn(),
    withApple: vi.fn(),
    sendEmailOtp: vi.fn(),
    verifyEmailOtp: vi.fn(),
    isGuest: authState.guest,
    continueAsGuest: vi.fn(),
  }),
}));
vi.mock('@/lib/useIdentityTaken', () => ({ useIdentityTaken: () => vi.fn() }));
vi.mock('@/lib/authErrorReset', () => ({ useClearAuthErrorOnForeground: vi.fn() }));
vi.mock('@/lib/flags', () => ({ useGuestSigninAllowed: () => authState.guestAllowed }));

describe('AuthFlow main doors', () => {
  it('renders login and signup with their visible account actions', () => {
    expect(text(<AuthFlow flow="login" />)).toMatch(/email/i);
    expect(text(<AuthFlow flow="signup" />)).toMatch(/create account|sign up/i);
    authState.guest = true;
    authState.guestAllowed = false;
    expect(text(<AuthFlow flow="login" />)).toMatch(/welcome back|way to sign in/i);
  });
});
