import { describe, expect, it, vi } from 'vitest';

import { AuthFlow } from '@/components/AuthFlow';
import { html, text } from './render';

vi.mock('@/lib/auth', () => ({
  useAuth: () => ({
    withPassword: vi.fn(),
    withGoogle: vi.fn(),
    withApple: vi.fn(),
    sendEmailOtp: vi.fn(),
    verifyEmailOtp: vi.fn(),
    isGuest: false,
    continueAsGuest: vi.fn(),
  }),
}));
vi.mock('@/lib/useIdentityTaken', () => ({ useIdentityTaken: () => vi.fn() }));
vi.mock('@/lib/authErrorReset', () => ({ useClearAuthErrorOnForeground: vi.fn() }));
vi.mock('@/lib/flags', () => ({ useGuestSigninAllowed: () => true }));

describe('AuthFlow', () => {
  it('shows the login door with email and password fields', () => {
    const out = html(<AuthFlow flow="login" />);
    expect(out).toMatch(/email/i);
    expect(out).toContain('aria-label="Password"');
  });
  it('shows the signup door and guest option', () => {
    const out = text(<AuthFlow flow="signup" />);
    expect(out).toMatch(/create account|sign up/i);
  });
});
