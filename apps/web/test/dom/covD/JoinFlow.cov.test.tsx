// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { api, installDom, mount } from '../harness';

type User = Record<string, unknown>;
const auth: { session: { user: User; access_token: string } | null } = { session: null };
const asUser = (user: User | null) => {
  auth.session = user ? { user: { id: 'u1', ...user }, access_token: 'tok' } : null;
};

beforeAll(async () => {
  await installDom();
  vi.doMock('@/lib/auth', () => ({
    useAuth: () => ({
      session: auth.session,
      profileId: auth.session ? 'p1' : null,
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
});
beforeEach(() =>
  asUser({ email: 'ravi.k@example.com', user_metadata: { full_name: 'Ravi Kumar' } }),
);

const preview = (over: Record<string, unknown> = {}) => ({
  group: { id: 'g1', name: 'Goa trip', type: 'trip', cover_emoji: '🏖️' },
  memberCount: 3,
  claimable: [],
  ...over,
});

async function open(props: { resume?: boolean } = {}) {
  const { JoinFlow } = await import('../../../src/components/JoinFlow');
  return mount(<JoinFlow token="tok-1" {...props} />);
}
const accepts = () => api.calls.filter((c) => c.path === 'acceptInvite');

describe('JoinFlow', () => {
  it('says the link is broken when the preview fails', async () => {
    api.handlers.previewInvite = () => {
      throw new Error('JWT expired');
    };
    await open();
    expect(await screen.findByText('This link does not work')).toBeTruthy();
    expect(document.body.textContent).not.toContain('JWT');
  });

  it('defaults the claim to the best name match and asks to join as them', async () => {
    api.handlers.previewInvite = () =>
      preview({
        claimable: [
          { memberId: 'm7', name: 'Ravi Kumar' },
          { memberId: 'm8', name: 'Priya' },
        ],
      });
    api.handlers.acceptInvite = () => ({ pending: true, group: { id: 'g1' } });
    await open();
    expect(await screen.findByText('Which one are you?')).toBeTruthy();
    expect(screen.getByText('3 people are splitting costs here.')).toBeTruthy();
    const ravi = screen.getByRole('button', { name: 'Ravi Kumar' });
    expect(ravi.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Priya' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ask to join as Priya' }));
    await waitFor(() => expect(accepts()).toHaveLength(1));
    expect(accepts()[0]!.args[0]).toMatchObject({ token: 'tok-1', claimMemberId: 'm8' });
    expect(await screen.findByText('Asked')).toBeTruthy();
    expect(document.body.textContent).toContain('confirm you are Priya');
    api.handlers.acceptInvite = () => ({ pending: false, group: { id: 'g1' } });
    fireEvent.click(screen.getByText('Join as someone new instead'));
    await waitFor(() => expect(api.router.replace).toHaveBeenCalledWith('/g/g1'));
    expect(accepts()[1]!.args[0]).toMatchObject({ claimMemberId: null });
  });

  it('joins as someone new and routes into the group', async () => {
    api.handlers.previewInvite = () => preview({ claimable: [{ memberId: 'm7', name: 'Zed' }] });
    api.handlers.acceptInvite = () => ({ pending: false, group: { id: 'g5' } });
    await open();
    fireEvent.click(await screen.findByRole('button', { name: 'None of these' }));
    fireEvent.click(screen.getByRole('button', { name: 'Join Goa trip' }));
    await waitFor(() => expect(api.router.replace).toHaveBeenCalledWith('/g/g5'));
  });

  it.each([
    ['ACCOUNT_REQUIRED', /You need an account/],
    ['REMOVED_FROM_GROUP', /You were removed/],
    ['NOT_EMPLOYED', /not marked as working/],
    ['LEFT_GROUP', /You left this group/],
    ['VENDOR_INVITE_FOR_MEMBER', /already in this business/],
    ['something else', /couldn|could not|try again/i],
  ])('explains a %s refusal', async (code, text) => {
    api.handlers.previewInvite = () => preview();
    api.handlers.acceptInvite = () => {
      throw Object.assign(new Error(code), { code });
    };
    await open();
    fireEvent.click(await screen.findByRole('button', { name: 'Join Goa trip' }));
    await waitFor(() => expect(document.querySelector('.error')?.textContent).toMatch(text));
  });

  it('auto-joins when resuming after sign-in', async () => {
    api.handlers.previewInvite = () => preview({ group: { id: 'g2', name: ' ', type: 'trip' } });
    api.handlers.acceptInvite = () => ({ pending: false, group: { id: 'g2' } });
    await open({ resume: true });
    await waitFor(() => expect(api.router.replace).toHaveBeenCalledWith('/g/g2'));
    expect(accepts()).toHaveLength(1);
  });

  it('asks a signed-out visitor to sign up, and shows the sign-in form', async () => {
    asUser(null);
    api.handlers.previewInvite = () => preview();
    await open();
    expect(await screen.findByText(/You're invited to Goa trip/)).toBeTruthy();
    expect(screen.getByTestId('join-account-why').textContent).toMatch(/Create a free account/);
    fireEvent.click(screen.getByText('Log in'));
    await waitFor(() => expect(screen.queryByText('Sign up to join')).toBeNull());
    expect(document.body.textContent).toMatch(/Create a free account to join Goa trip/);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByText('Sign up to join')).toBeTruthy();
    expect(accepts()).toHaveLength(0);
  });

  it('asks a guest to upgrade, and uses the company wording', async () => {
    asUser({ is_anonymous: true, user_metadata: {} });
    api.handlers.previewInvite = () =>
      preview({ group: { id: 'c1', name: 'Acme', type: 'company' } });
    await open();
    expect(await screen.findByText('Create an account to join')).toBeTruthy();
    expect(document.body.textContent).toContain('You are using Waves as a guest');
    expect(document.body.textContent).toContain("Your team's business on Waves");
  });

  it('uses the company reason for a signed-out visitor', async () => {
    asUser(null);
    api.handlers.previewInvite = () =>
      preview({ group: { id: 'c1', name: 'Acme', type: 'company' } });
    await open();
    expect((await screen.findByTestId('join-account-why')).textContent).toMatch(
      /private to you and the admin/,
    );
    fireEvent.click(screen.getByText('Sign up to join'));
    await waitFor(() => expect(screen.queryByText('Sign up to join')).toBeNull());
    expect(screen.getByTestId('join-account-why').textContent).toMatch(/private to you/);
  });

  it('stops a family join without a verified phone and points at the app', async () => {
    api.handlers.previewInvite = () => preview({ group: { id: 'f1', name: 'Home', type: 'home' } });
    api.handlers.myGroups = () => [];
    await open();
    expect(await screen.findByTestId('join-family-needs-phone')).toBeTruthy();
    expect(accepts()).toHaveLength(0);
  });

  it('lets a family member already in the group straight back in', async () => {
    api.handlers.previewInvite = () => preview({ group: { id: 'f1', name: 'Home', type: 'home' } });
    api.handlers.myGroups = () => [{ id: 'f1' }];
    api.handlers.acceptInvite = () => {
      throw Object.assign(new Error('PHONE_REQUIRED'), { code: 'PHONE_REQUIRED' });
    };
    await open();
    const join = await screen.findByRole('button', { name: 'Join Home' });
    await waitFor(() => expect((join as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(join);
    expect(await screen.findByTestId('join-family-needs-phone')).toBeTruthy();
  });

  it('treats a failed membership lookup as not in the group', async () => {
    api.handlers.previewInvite = () =>
      preview({ group: { id: 'f1', name: 'Home', type: 'couple' } });
    api.handlers.myGroups = () => {
      throw new Error('offline');
    };
    await open();
    expect(await screen.findByTestId('join-family-needs-phone')).toBeTruthy();
  });
});
